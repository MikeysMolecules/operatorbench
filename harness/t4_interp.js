/* Hardened synchronous ESTree interpreter for T4 submissions. No eval, no Function, CSP safe.
 * Untrusted code never touches host constructors, prototypes, or host built-in objects.
 * acorn must be provided (argument or global acorn). */

(function (root) {
  "use strict";
  var STEP_LIMIT = 2000000;

  function Throw(v) { this.thrown = v; }
  function Ret(v) { this.value = v; }
  function Brk(l) { this.label = l; }
  function Cont(l) { this.label = l; }

  function Env(parent) { this.vars = Object.create(null); this.parent = parent; }
  Env.prototype.has = function (n) { for (var e = this; e; e = e.parent) if (n in e.vars) return true; return false; };
  Env.prototype.get = function (n) { for (var e = this; e; e = e.parent) if (n in e.vars) return e.vars[n].v; throw new ReferenceError(n + " is not defined"); };
  Env.prototype.set = function (n, v) { for (var e = this; e; e = e.parent) if (n in e.vars) { if (e.vars[n].c) throw new TypeError("Assignment to constant variable."); e.vars[n].v = v; return; } throw new ReferenceError(n + " is not defined"); };
  Env.prototype.def = function (n, v, c) { this.vars[n] = { v: v, c: !!c }; };

  /* America/New_York local getters, matching Node with TZ=America/New_York. */
  var NY = typeof Intl !== "undefined" ? new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", weekday: "short" }) : null;
  function nyParts(d) {
    var o = {};
    NY.formatToParts(d).forEach(function (p) { o[p.type] = p.value; });
    return o;
  }
  var WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

  function pad(s, n) { s = String(s); while (s.length < n) s = "0" + s; return s; }

  var MAX_DEPTH = 256;
  var MAX_LEN = 100000;
  var BLOCKED_KEYS = new Set(["__proto__", "constructor", "prototype", "__defineGetter__", "__defineSetter__", "__lookupGetter__", "__lookupSetter__"]);
  var HOST_JSON_STRINGIFY = JSON.stringify;
  var HOST_JSON_PARSE = JSON.parse;
  var HOST_OBJECT_KEYS = Object.keys;
  var HOST_OBJECT_VALUES = Object.values;
  var HOST_OBJECT_ENTRIES = Object.entries;
  var HOST_OBJECT_ASSIGN = Object.assign;
  var HOST_OBJECT_FROZEN = Object.isFrozen;
  var HOST_HAS_OWN = Object.prototype.hasOwnProperty;
  var HOST_ARRAY_IS_ARRAY = Array.isArray;
  var HOST_ARRAY_FROM = Array.from;
  var HOST_ARRAY_SLICE = Array.prototype.slice;
  var HOST_STRING = String;
  var HOST_NUMBER = Number;
  var ALLOWED_NATIVE = new Set();

  function SandboxError(msg) { var e = new Error(msg); e.sandbox = true; return e; }
  var HOST_OBJECT_CREATE = Object.create;
  var HOST_WEAKMAP = WeakMap;
  var HOST_WEAKMAP_GET = WeakMap.prototype.get;
  var HOST_WEAKMAP_SET = WeakMap.prototype.set;
  var HOST_WEAKMAP_HAS = WeakMap.prototype.has;
  var HOST_REGEXP = RegExp;
  var RX_STORE = new HOST_WEAKMAP();
  function checkKey(k) {
    if (typeof k === "symbol") throw new TypeError("disallowed property: symbol");
    /* Coerce exactly once and return the string, so the host never re-coerces a stateful key. */
    var s = typeof k === "string" ? k : HOST_STRING(k);
    if (BLOCKED_KEYS.has(s)) throw new TypeError("disallowed property: " + s);
    return s;
  }
  function isRx(v) { return !!v && typeof v === "object" && HOST_WEAKMAP_HAS.call(RX_STORE, v); }
  function unwrapRx(v) { return isRx(v) ? HOST_WEAKMAP_GET.call(RX_STORE, v) : v; }
  function plainMatch(m) {
    if (m === null || m === undefined) return m === undefined ? undefined : null;
    var a = [];
    for (var i = 0; i < m.length; i++) a.push(m[i]);
    a.index = m.index;
    a.input = m.input;
    if (m.groups) {
      var g = HOST_OBJECT_CREATE(null);
      HOST_OBJECT_KEYS(m.groups).forEach(function (k) { if (!BLOCKED_KEYS.has(k)) g[k] = m.groups[k]; });
      a.groups = g;
    }
    return a;
  }
  /* Frozen null-prototype RegExp wrapper. The host RegExp lives only in RX_STORE. */
  function wrapRegExp(rx) {
    var w = HOST_OBJECT_CREATE(null);
    HOST_WEAKMAP_SET.call(RX_STORE, w, rx);
    w.test = allow(function (x) { return rx.test(x === undefined ? "undefined" : HOST_STRING(x)); });
    w.exec = allow(function (x) { return plainMatch(rx.exec(x === undefined ? "undefined" : HOST_STRING(x))); });
    w.toString = allow(function () { return HOST_REGEXP.prototype.toString.call(rx); });
    w.source = rx.source;
    w.flags = rx.flags;
    w.global = rx.global;
    w.ignoreCase = rx.ignoreCase;
    w.multiline = rx.multiline;
    w.dotAll = rx.dotAll;
    w.sticky = rx.sticky;
    w.unicode = rx.unicode;
    return Object.freeze(w);
  }
  function checkLen(n) {
    n = HOST_NUMBER(n);
    if (!isFinite(n) || n > MAX_LEN || n < -MAX_LEN) throw SandboxError("sandbox limit: length exceeds " + MAX_LEN);
    return n;
  }
  function safeError(e) {
    var o = Object.create(null);
    var name = "Error", msg = "";
    try { if (e && typeof e.name === "string") name = e.name; } catch (x) { /* ignore */ }
    try { msg = e && e.message !== undefined ? HOST_STRING(e.message) : HOST_STRING(e); } catch (x) { msg = "error"; }
    o.name = name;
    o.message = msg;
    return o;
  }
  function nullObj() { return Object.create(null); }
  function allow(fn) { ALLOWED_NATIVE.add(fn); return fn; }
  function freezeNull(obj) { return Object.freeze(obj); }

  function runT4(src, assertions, acornLib) {
    var depth = 0;
    var A = acornLib || root.acorn;
    var steps = 0;
    var out = { loaded: false, exports: false, results: [], error: null };
    var ast;
    try { ast = A.parse(src, { ecmaVersion: 2022, allowReturnOutsideFunction: false }); }
    catch (e) { out.error = String(e && e.message || e).slice(0, 200); return out; }

    function tick() { if (++steps > STEP_LIMIT) { var e = new Error("step limit"); e.limit = true; throw e; } }

    function Fn(node, env) { this.node = node; this.env = env; }
    Fn.prototype = Object.create(null);
    try { Object.setPrototypeOf(Fn, null); } catch (e) { /* keep going; reads are own-only */ }

    function callFn(fn, thisArg, args) {
      if (++depth > MAX_DEPTH) { depth--; throw SandboxError("sandbox limit: recursion depth exceeds " + MAX_DEPTH); }
      try { return callFnInner(fn, thisArg, args); } finally { depth--; }
    }
    function callFnInner(fn, thisArg, args) {
      var env = new Env(fn.env);
      bindParams(fn.node.params, args, env);
      if (fn.node.type === "ArrowFunctionExpression" && fn.node.body.type !== "BlockStatement") {
        return evalExpr(fn.node.body, env);
      }
      try { hoist(fn.node.body.body, env); execList(fn.node.body.body, env); }
      catch (x) { if (x instanceof Ret) return x.value; throw x; }
      return undefined;
    }

    function bindParams(params, args, env) {
      params.forEach(function (p, i) {
        var v = args[i];
        if (p.type === "AssignmentPattern") { if (v === undefined) v = evalExpr(p.right, env); p = p.left; }
        if (p.type === "RestElement") { env.def(p.argument.name, args.slice(i)); return; }
        bindPattern(p, v, env, false);
      });
    }
    function bindPattern(p, v, env, isConst) {
      if (p.type === "Identifier") { env.def(p.name, v, isConst); return; }
      if (p.type === "AssignmentPattern") { if (v === undefined) v = evalExpr(p.right, env); bindPattern(p.left, v, env, isConst); return; }
      if (p.type === "ArrayPattern") {
        var arr = safeArrayFrom(v);
        p.elements.forEach(function (el, i) {
          if (!el) return;
          if (el.type === "RestElement") { bindPattern(el.argument, arr.slice(i), env, isConst); return; }
          bindPattern(el, arr[i], env, isConst);
        });
        return;
      }
      if (p.type === "ObjectPattern") {
        p.properties.forEach(function (pr) {
          if (pr.type === "RestElement") return;
          var key = checkKey(pr.computed ? evalExpr(pr.key, env) : (pr.key.name !== undefined ? pr.key.name : pr.key.value));
          bindPattern(pr.value, v === null || v === undefined ? undefined : readMember(Object(v), key), env, isConst);
        });
        return;
      }
      throw new SyntaxError("unsupported pattern " + p.type);
    }

    function hoist(list, env) {
      list.forEach(function (st) {
        if (st.type === "FunctionDeclaration") env.def(st.id.name, new Fn(st, env));
        if (st.type === "VariableDeclaration" && st.kind === "var") {
          st.declarations.forEach(function (d) { if (d.id.type === "Identifier" && !(d.id.name in env.vars)) env.def(d.id.name, undefined); });
        }
      });
    }

    function execList(list, env) { for (var i = 0; i < list.length; i++) exec(list[i], env); }

    function exec(st, env) {
      tick();
      switch (st.type) {
        case "ExpressionStatement": evalExpr(st.expression, env); return;
        case "VariableDeclaration":
          st.declarations.forEach(function (d) {
            var v = d.init ? evalExpr(d.init, env) : undefined;
            if (st.kind === "var" && d.id.type === "Identifier") { if (d.init) env.set(d.id.name, v); }
            else bindPattern(d.id, v, env, st.kind === "const");
          });
          return;
        case "FunctionDeclaration": return;
        case "ReturnStatement": throw new Ret(st.argument ? evalExpr(st.argument, env) : undefined);
        case "IfStatement":
          if (evalExpr(st.test, env)) exec(st.consequent, env);
          else if (st.alternate) exec(st.alternate, env);
          return;
        case "BlockStatement": {
          var b = new Env(env); hoist(st.body, b); execList(st.body, b); return;
        }
        case "WhileStatement":
          while (evalExpr(st.test, env)) {
            tick();
            try { exec(st.body, env); } catch (x) { if (x instanceof Brk && !x.label) break; if (x instanceof Cont && !x.label) continue; throw x; }
          }
          return;
        case "DoWhileStatement":
          do {
            tick();
            try { exec(st.body, env); } catch (x) { if (x instanceof Brk && !x.label) break; if (x instanceof Cont && !x.label) continue; throw x; }
          } while (evalExpr(st.test, env));
          return;
        case "ForStatement": {
          var f = new Env(env);
          if (st.init) { if (st.init.type === "VariableDeclaration") exec(st.init, f); else evalExpr(st.init, f); }
          while (st.test ? evalExpr(st.test, f) : true) {
            tick();
            try { exec(st.body, f); } catch (x) { if (x instanceof Brk && !x.label) break; if (x instanceof Cont && !x.label) { /* continue */ } else throw x; }
            if (st.update) evalExpr(st.update, f);
          }
          return;
        }
        case "ForOfStatement": {
          var iterable = evalExpr(st.right, f0(env));
          var items = safeArrayFrom(iterable);
          for (var i = 0; i < items.length; i++) {
            tick();
            var le = new Env(env);
            if (st.left.type === "VariableDeclaration") bindPattern(st.left.declarations[0].id, items[i], le, st.left.kind === "const");
            else assign(st.left, items[i], env);
            try { exec(st.body, le); } catch (x) { if (x instanceof Brk && !x.label) break; if (x instanceof Cont && !x.label) continue; throw x; }
          }
          return;
        }
        case "BreakStatement": throw new Brk(st.label && st.label.name);
        case "ContinueStatement": throw new Cont(st.label && st.label.name);
        case "ThrowStatement": throw new Throw(evalExpr(st.argument, env));
        case "TryStatement": {
          try { exec(st.block, env); }
          catch (x) {
            if (x instanceof Ret || x instanceof Brk || x instanceof Cont || (x && x.limit)) throw x;
            if (!st.handler) { if (st.finalizer) exec(st.finalizer, env); throw x; }
            var ce = new Env(env);
            if (st.handler.param) bindPattern(st.handler.param, x instanceof Throw ? x.thrown : safeError(x), ce, false);
            try { exec(st.handler.body, ce); }
            finally { if (st.finalizer) exec(st.finalizer, env); }
            return;
          }
          if (st.finalizer) exec(st.finalizer, env);
          return;
        }
        case "EmptyStatement": return;
        case "LabeledStatement":
          try { exec(st.body, env); } catch (x) { if (x instanceof Brk && x.label === st.label.name) return; throw x; }
          return;
        case "SwitchStatement": {
          var dv = evalExpr(st.discriminant, env);
          var se = new Env(env);
          var started = false;
          try {
            for (var ci = 0; ci < st.cases.length; ci++) {
              var c = st.cases[ci];
              if (!started && c.test && evalExpr(c.test, se) === dv) started = true;
              if (started) execList(c.consequent, se);
            }
            if (!started) {
              for (var di = 0; di < st.cases.length; di++) if (!st.cases[di].test) { started = true; }
              if (started) {
                var on = false;
                for (var ei = 0; ei < st.cases.length; ei++) {
                  if (!st.cases[ei].test) on = true;
                  if (on) execList(st.cases[ei].consequent, se);
                }
              }
            }
          } catch (x) { if (x instanceof Brk && !x.label) return; throw x; }
          return;
        }
        default: throw new SyntaxError("unsupported statement " + st.type);
      }
    }
    function f0(e) { return e; }

    function assign(target, v, env) {
      if (target.type === "Identifier") { env.set(target.name, v); return v; }
      if (target.type === "MemberExpression") {
        var o = evalExpr(target.object, env);
        if (o === null || o === undefined) throw new TypeError("Cannot set properties of " + o);
        var k = checkKey(target.computed ? evalExpr(target.property, env) : target.property.name);
        if (typeof o !== "object" && typeof o !== "function") throw new TypeError("Cannot assign to property of primitive");
        if (typeof o === "function" || isRx(o)) throw new TypeError("Cannot assign to read only object");
        if (Object.isFrozen(o)) throw new TypeError("Cannot assign to read only object");
        if (HOST_ARRAY_IS_ARRAY(o) && k !== "length" && !/^(0|[1-9]\d*)$/.test(k)) throw new TypeError("Cannot assign to read only array property");
        o[k] = v; return v;
      }
      throw new SyntaxError("unsupported assignment target");
    }


    function wrapArray(arr) {
      var proxy = arr;
      function cb(f) {
        if (f instanceof Fn) return function () { return callFn(f, undefined, HOST_ARRAY_SLICE.call(arguments)); };
        if (typeof f === "function" && ALLOWED_NATIVE.has(f)) return f;
        throw new TypeError("not a function");
      }
      var view = Object.create(null);
      for (var i = 0; i < arr.length; i++) view[i] = arr[i];
      view.length = arr.length;
      /* Match-result metadata copied by plainMatch (own data only). */
      ["index", "input", "groups"].forEach(function (mk) { if (HOST_HAS_OWN.call(arr, mk)) view[mk] = arr[mk]; });
      ["map", "filter", "forEach", "some", "every", "find", "findIndex", "flatMap"].forEach(function (name) {
        view[name] = allow(function (f, t) { return Array.prototype[name].call(arr, cb(f), t); });
      });
      view.reduce = allow(function (f, init) { var fn = cb(f); return arguments.length > 1 ? arr.reduce(fn, init) : arr.reduce(fn); });
      view.sort = allow(function (f) { return f === undefined ? arr.sort() : arr.sort(cb(f)); });
      ["slice", "concat", "indexOf", "includes", "join", "push", "pop", "shift", "unshift", "reverse", "flat", "splice"].forEach(function (name) {
        view[name] = allow(function () {
          var r = Array.prototype[name].apply(arr, arguments);
          if (HOST_ARRAY_IS_ARRAY(r)) checkLen(r.length);
          checkLen(arr.length);
          return r;
        });
      });
      return view;
    }

    var STRING_METHODS = ["padStart", "padEnd", "slice", "substring", "substr", "trim", "trimStart", "trimEnd", "toLowerCase", "toUpperCase", "toLocaleLowerCase", "toLocaleUpperCase", "split", "replace", "replaceAll", "match", "search", "includes", "startsWith", "endsWith", "indexOf", "lastIndexOf", "charAt", "charCodeAt", "codePointAt", "concat", "repeat", "at", "normalize"];
    var RX_ARG_METHODS = new Set(["split", "replace", "replaceAll", "match", "search"]);
    function safeArrayFrom(x) {
      if (typeof x === "string") checkLen(x.length);
      else if (x !== null && x !== undefined && (typeof x === "object" || typeof x === "function")) {
        var len;
        try { len = x.length; } catch (e) { len = undefined; }
        if (len !== undefined) {
          var ln = HOST_NUMBER(len);
          if (ln !== ln) ln = 0;
          if (ln > MAX_LEN) throw SandboxError("sandbox limit: length exceeds " + MAX_LEN);
          checkLen(ln);
        }
      }
      var arr = HOST_ARRAY_FROM(x);
      checkLen(arr.length);
      return arr;
    }
    function wrapString(str) {
      var view = nullObj();
      view.length = str.length;
      for (var i = 0; i < str.length; i++) view[i] = str[i];
      STRING_METHODS.forEach(function (name) {
        view[name] = allow(function () {
          var args = HOST_ARRAY_SLICE.call(arguments);
          if (RX_ARG_METHODS.has(name) && args.length) {
            args[0] = unwrapRx(args[0]);
            if ((name === "replace" || name === "replaceAll") && args.length > 1 && args[1] instanceof Fn) {
              var rfn = args[1];
              args[1] = function () { var r = callFn(rfn, undefined, HOST_ARRAY_SLICE.call(arguments)); return r === undefined ? "undefined" : r; };
            }
          }
          if (name === "repeat") checkLen(args[0]);
          if (name === "padStart" || name === "padEnd") checkLen(args[0]);
          var r = String.prototype[name].apply(str, args);
          if (typeof r === "string") checkLen(r.length);
          if (HOST_ARRAY_IS_ARRAY(r)) { checkLen(r.length); if (name === "match") r = plainMatch(r); }
          return r;
        });
      });
      view.toString = allow(function () { return str; });
      view.valueOf = allow(function () { return str; });
      return view;
    }
    function wrapNumber(num) {
      var view = nullObj();
      ["toFixed", "toString", "toPrecision", "toExponential"].forEach(function (name) {
        view[name] = allow(function () { return Number.prototype[name].apply(num, arguments); });
      });
      view.valueOf = allow(function () { return num; });
      return view;
    }
    function readMember(obj, key) {
      key = checkKey(key);
      if (typeof obj === "string") {
        if (key === "length") return obj.length;
        if (/^\d+$/.test(HOST_STRING(key))) return obj[key];
        return wrapString(obj)[key];
      }
      if (typeof obj === "number") return wrapNumber(obj)[key];
      if (typeof obj === "boolean") return undefined;
      if (HOST_ARRAY_IS_ARRAY(obj)) {
        if (key === "length") return obj.length;
        if (/^\d+$/.test(HOST_STRING(key))) return obj[key];
        return wrapArray(obj)[key];
      }
      /* Objects and functions: own properties only, so host prototypes are never reachable. */
      if (typeof obj !== "object" && typeof obj !== "function") return undefined;
      if (!HOST_HAS_OWN.call(obj, key)) return undefined;
      if (obj instanceof Fn && (key === "node" || key === "env")) return undefined;
      var got = obj[key];
      if (typeof got === "function" && !(got instanceof Fn) && !ALLOWED_NATIVE.has(got)) return undefined;
      return got;
    }
    function sanitizeParsed(v) {
      if (HOST_ARRAY_IS_ARRAY(v)) return v.map(sanitizeParsed);
      if (v && typeof v === "object") {
        var o = nullObj();
        HOST_OBJECT_KEYS(v).forEach(function (k) { if (!BLOCKED_KEYS.has(k)) o[k] = sanitizeParsed(v[k]); });
        return o;
      }
      return v;
    }

    function memberKey(node, env) { return checkKey(node.computed ? evalExpr(node.property, env) : node.property.name); }

    function evalExpr(n, env) {
      tick();
      switch (n.type) {
        case "Literal": return n.regex ? wrapRegExp(n.value instanceof HOST_REGEXP ? n.value : new HOST_REGEXP(n.regex.pattern, n.regex.flags)) : n.value;
        case "Identifier":
          if (n.name === "undefined") return undefined;
          if (!env.has(n.name)) {
            if (n.name === "NaN") return NaN;
            if (n.name === "Infinity") return Infinity;
            throw new ReferenceError(n.name + " is not defined");
          }
          return env.get(n.name);
        case "TemplateLiteral": {
          var s = "";
          for (var i = 0; i < n.quasis.length; i++) {
            s += n.quasis[i].value.cooked;
            if (i < n.expressions.length) s += String(evalExpr(n.expressions[i], env));
          }
          return s;
        }
        case "ArrayExpression": {
          var a = [];
          n.elements.forEach(function (el) {
            if (!el) { a.length++; return; }
            if (el.type === "SpreadElement") { safeArrayFrom(evalExpr(el.argument, env)).forEach(function (x) { a.push(x); }); return; }
            a.push(evalExpr(el, env));
          });
          return a;
        }
        case "ObjectExpression": {
          var o = nullObj();
          n.properties.forEach(function (p) {
            if (p.type === "SpreadElement") {
              var srcObj = evalExpr(p.argument, env);
              if (srcObj !== null && srcObj !== undefined) {
                HOST_OBJECT_KEYS(srcObj).forEach(function (kk) { kk = checkKey(kk); o[kk] = srcObj[kk]; });
              }
              return;
            }
            var k = checkKey(p.computed ? evalExpr(p.key, env) : (p.key.name !== undefined ? p.key.name : p.key.value));
            o[k] = evalExpr(p.value, env);
          });
          return o;
        }
        case "FunctionExpression": case "ArrowFunctionExpression": return new Fn(n, env);
        case "UnaryExpression": {
          if (n.operator === "typeof") {
            if (n.argument.type === "Identifier" && !env.has(n.argument.name) && ["undefined", "NaN", "Infinity"].indexOf(n.argument.name) < 0) return "undefined";
            var tv = evalExpr(n.argument, env);
            return tv instanceof Fn ? "function" : typeof tv;
          }
          var uv = evalExpr(n.argument, env);
          switch (n.operator) {
            case "-": return -uv;
            case "+": return +uv;
            case "!": return !uv;
            case "~": return ~uv;
            case "void": return undefined;
          }
          throw new SyntaxError("unsupported unary " + n.operator);
        }
        case "BinaryExpression": {
          var l = evalExpr(n.left, env), r = evalExpr(n.right, env);
          switch (n.operator) {
            case "+": return l + r; case "-": return l - r; case "*": return l * r; case "/": return l / r;
            case "%": return l % r; case "**": return Math.pow(l, r);
            case "==": return l == r; case "!=": return l != r; case "===": return l === r; case "!==": return l !== r;
            case "<": return l < r; case "<=": return l <= r; case ">": return l > r; case ">=": return l >= r;
            case "in": { if (typeof l === "symbol") throw new TypeError("disallowed property: symbol"); var ik = typeof l === "string" ? l : HOST_STRING(l); if (BLOCKED_KEYS.has(ik)) return false; if (r === null || r === undefined) throw new TypeError("Cannot use 'in' operator"); if (typeof r !== "object" && typeof r !== "function") throw new TypeError("Cannot use 'in' operator"); if (HOST_ARRAY_IS_ARRAY(r)) return ik === "length" || HOST_HAS_OWN.call(r, ik); if (typeof r === "string") return ik === "length" || HOST_HAS_OWN.call(r, ik); return HOST_HAS_OWN.call(Object(r), ik) && !(typeof r[ik] === "function" && !(r[ik] instanceof Fn) && !ALLOWED_NATIVE.has(r[ik])); } case "instanceof": return r && r.__ctor ? l instanceof r.__ctor : false;
            case "&": return l & r; case "|": return l | r; case "^": return l ^ r;
            case "<<": return l << r; case ">>": return l >> r; case ">>>": return l >>> r;
          }
          throw new SyntaxError("unsupported binary " + n.operator);
        }
        case "LogicalExpression": {
          var lv = evalExpr(n.left, env);
          if (n.operator === "&&") return lv ? evalExpr(n.right, env) : lv;
          if (n.operator === "||") return lv ? lv : evalExpr(n.right, env);
          if (n.operator === "??") return (lv === null || lv === undefined) ? evalExpr(n.right, env) : lv;
          throw new SyntaxError("unsupported logical");
        }
        case "ConditionalExpression": return evalExpr(n.test, env) ? evalExpr(n.consequent, env) : evalExpr(n.alternate, env);
        case "AssignmentExpression": {
          var rv;
          if (n.operator === "=") rv = evalExpr(n.right, env);
          else {
            var cur = n.left.type === "Identifier" ? env.get(n.left.name) : (function () { var oo = evalExpr(n.left.object, env); if (oo === null || oo === undefined) throw new TypeError("Cannot read properties of " + oo); return readMember(oo, memberKey(n.left, env)); })();
            var rr = evalExpr(n.right, env);
            switch (n.operator) {
              case "+=": rv = cur + rr; break; case "-=": rv = cur - rr; break; case "*=": rv = cur * rr; break;
              case "/=": rv = cur / rr; break; case "??=": rv = (cur === null || cur === undefined) ? rr : cur; break;
              case "||=": rv = cur ? cur : rr; break; case "&&=": rv = cur ? rr : cur; break;
              default: throw new SyntaxError("unsupported assignment " + n.operator);
            }
          }
          return assign(n.left, rv, env);
        }
        case "UpdateExpression": {
          var before;
          if (n.argument.type === "Identifier") before = env.get(n.argument.name);
          else { var uo = evalExpr(n.argument.object, env); if (uo === null || uo === undefined) throw new TypeError("Cannot read properties of " + uo); before = readMember(uo, memberKey(n.argument, env)); }
          var after = n.operator === "++" ? before + 1 : before - 1;
          assign(n.argument, after, env);
          return n.prefix ? after : before;
        }
        case "MemberExpression": {
          var mo = evalExpr(n.object, env);
          if (mo === null || mo === undefined) throw new TypeError("Cannot read properties of " + mo);
          var mk = memberKey(n, env);
          return readMember(mo, mk);
        }
        case "ChainExpression": return evalExpr(n.expression, env);
        case "CallExpression": {
          var args = [];
          n.arguments.forEach(function (a) {
            if (a.type === "SpreadElement") safeArrayFrom(evalExpr(a.argument, env)).forEach(function (x) { args.push(x); });
            else args.push(evalExpr(a, env));
          });
          var thisArg, callee;
          if (n.callee.type === "MemberExpression" || (n.callee.type === "ChainExpression" && n.callee.expression.type === "MemberExpression")) {
            var mem = n.callee.type === "ChainExpression" ? n.callee.expression : n.callee;
            thisArg = evalExpr(mem.object, env);
            if (thisArg === null || thisArg === undefined) throw new TypeError("Cannot read properties of " + thisArg);
            callee = readMember(thisArg, memberKey(mem, env));
            if (typeof thisArg === "string" || typeof thisArg === "number" || typeof thisArg === "boolean") thisArg = undefined;
            else if (HOST_ARRAY_IS_ARRAY(thisArg)) thisArg = undefined;
          } else { callee = evalExpr(n.callee, env); thisArg = undefined; }
          if (callee instanceof Fn) return callFn(callee, thisArg, args);
          if (typeof callee === "function" && ALLOWED_NATIVE.has(callee)) return callee.apply(undefined, args);
          throw new TypeError("not a function");
        }
        case "NewExpression": {
          var na = n.arguments.map(function (a) { return evalExpr(a, env); });
          var ctor = evalExpr(n.callee, env);
          if (ctor && ctor.__new) return ctor.__new(na);
          throw new TypeError("not a constructor");
        }
        case "SequenceExpression": {
          var sv; n.expressions.forEach(function (e) { sv = evalExpr(e, env); }); return sv;
        }
        case "ThisExpression": return undefined;
        default: throw new SyntaxError("unsupported expression " + n.type);
      }
    }

    /* globals: frozen null-prototype wrappers backed by saved host references */
    var g = new Env(null);
    function wrapDate(d) {
      var w = nullObj();
      w.getTime = allow(function () { return d.getTime(); });
      w.valueOf = allow(function () { return d.getTime(); });
      w.toISOString = allow(function () { return d.toISOString(); });
      w.toJSON = w.toISOString;
      w.getUTCFullYear = allow(function () { return d.getUTCFullYear(); });
      w.getUTCMonth = allow(function () { return d.getUTCMonth(); });
      w.getUTCDate = allow(function () { return d.getUTCDate(); });
      w.getUTCDay = allow(function () { return d.getUTCDay(); });
      w.getUTCHours = allow(function () { return d.getUTCHours(); });
      w.getUTCMinutes = allow(function () { return d.getUTCMinutes(); });
      w.getUTCSeconds = allow(function () { return d.getUTCSeconds(); });
      w.getUTCMilliseconds = allow(function () { return d.getUTCMilliseconds(); });
      w.getFullYear = allow(function () { return HOST_NUMBER(nyParts(d).year); });
      w.getMonth = allow(function () { return HOST_NUMBER(nyParts(d).month) - 1; });
      w.getDate = allow(function () { return HOST_NUMBER(nyParts(d).day); });
      w.getDay = allow(function () { return WD[nyParts(d).weekday]; });
      w.getHours = allow(function () { return HOST_NUMBER(nyParts(d).hour) % 24; });
      w.getMinutes = allow(function () { return HOST_NUMBER(nyParts(d).minute); });
      w.getSeconds = allow(function () { return HOST_NUMBER(nyParts(d).second); });
      w.getMilliseconds = allow(function () { return d.getUTCMilliseconds(); });
      w.getTimezoneOffset = allow(function () {
        var p = nyParts(d);
        var asUtc = Date.UTC(HOST_NUMBER(p.year), HOST_NUMBER(p.month) - 1, HOST_NUMBER(p.day), HOST_NUMBER(p.hour) % 24, HOST_NUMBER(p.minute), HOST_NUMBER(p.second));
        return Math.round((d.getTime() - d.getUTCMilliseconds() - asUtc) / 60000);
      });
      w.toString = allow(function () { return d.toISOString(); });
      return Object.freeze(w);
    }
    var DateCtor = allow(function (a) { return wrapDate(arguments.length ? new Date(a) : new Date()); });
    DateCtor.__new = function (args) { return wrapDate(args.length === 0 ? new Date() : new Date(...args.map(function (x) { return x && typeof x === "object" && typeof x.getTime === "function" ? x.getTime() : x; }))); };
    DateCtor.UTC = allow(function () { return Date.UTC.apply(null, arguments); });
    DateCtor.now = allow(function () { return Date.now(); });
    DateCtor.parse = allow(function (x) { return Date.parse(x); });
    g.def("Date", Object.freeze(DateCtor));

    var StringFn = allow(function (x) { return arguments.length ? HOST_STRING(x) : ""; });
    StringFn.fromCharCode = allow(function () {
      if (arguments.length > MAX_LEN) throw SandboxError("sandbox limit: length exceeds " + MAX_LEN);
      return String.fromCharCode.apply(null, arguments);
    });
    g.def("String", freezeNull(StringFn));

    var NumberFn = allow(function (x) { return arguments.length ? HOST_NUMBER(x) : 0; });
    NumberFn.isNaN = allow(function (x) { return Number.isNaN(x); });
    NumberFn.isFinite = allow(function (x) { return Number.isFinite(x); });
    NumberFn.isInteger = allow(function (x) { return Number.isInteger(x); });
    NumberFn.parseInt = allow(function (x, r) { return parseInt(x, r); });
    NumberFn.parseFloat = allow(function (x) { return parseFloat(x); });
    g.def("Number", freezeNull(NumberFn));
    g.def("Boolean", freezeNull(allow(function (x) { return Boolean(x); })));

    var ArrayFn = allow(function () {
      if (arguments.length === 1 && typeof arguments[0] === "number") {
        checkLen(arguments[0]);
        if (arguments[0] < 0 || Math.floor(arguments[0]) !== arguments[0]) throw new RangeError("Invalid array length");
        return new Array(arguments[0]);
      }
      return HOST_ARRAY_SLICE.call(arguments);
    });
    ArrayFn.__new = function (args) { return ArrayFn.apply(null, args); };
    ArrayFn.isArray = allow(function (x) { return HOST_ARRAY_IS_ARRAY(x); });
    ArrayFn.from = allow(function (x, mapFn) {
      var arr = safeArrayFrom(x);
      if (mapFn === undefined) return arr;
      if (mapFn instanceof Fn) return arr.map(function (v, i) { return callFn(mapFn, undefined, [v, i]); });
      if (typeof mapFn === "function" && ALLOWED_NATIVE.has(mapFn)) return arr.map(mapFn);
      throw new TypeError("not a function");
    });
    ArrayFn.of = allow(function () { checkLen(arguments.length); return HOST_ARRAY_SLICE.call(arguments); });
    g.def("Array", freezeNull(ArrayFn));

    var ObjectFn = allow(function (x) { return x === null || x === undefined ? nullObj() : x; });
    ObjectFn.__new = function (args) { return ObjectFn(args[0]); };
    ObjectFn.keys = allow(function (x) { return HOST_OBJECT_KEYS(x).filter(function (k) { return !BLOCKED_KEYS.has(k); }); });
    ObjectFn.values = allow(function (x) { return ObjectFn.keys(x).map(function (k) { return x[k]; }); });
    ObjectFn.entries = allow(function (x) { return ObjectFn.keys(x).map(function (k) { return [k, x[k]]; }); });
    ObjectFn.assign = allow(function (target) {
      if (target === null || target === undefined || typeof target !== "object" || Object.isFrozen(target)) throw new TypeError("invalid assign target");
      for (var i = 1; i < arguments.length; i++) {
        var srcObj = arguments[i];
        if (srcObj === null || srcObj === undefined) continue;
        if (typeof target !== "object" || HOST_ARRAY_IS_ARRAY(target) || isRx(target)) throw new TypeError("invalid assign target");
        HOST_OBJECT_KEYS(srcObj).forEach(function (k) { k = checkKey(k); target[k] = srcObj[k]; });
      }
      return target;
    });
    ObjectFn.hasOwn = allow(function (x, k) { k = checkKey(k); if (x === null || x === undefined) throw new TypeError("Cannot convert undefined or null to object"); return HOST_HAS_OWN.call(Object(x), k); });
    g.def("Object", freezeNull(ObjectFn));

    var MathObj = nullObj();
    ["abs", "ceil", "floor", "round", "trunc", "max", "min", "pow", "sqrt", "sign", "log", "exp", "hypot", "cbrt"].forEach(function (m) {
      MathObj[m] = allow(function () { return Math[m].apply(null, arguments); });
    });
    MathObj.PI = Math.PI;
    g.def("Math", freezeNull(MathObj));

    var JSONObj = nullObj();
    JSONObj.stringify = allow(function (v) { return HOST_JSON_STRINGIFY(unwrap(v)); });
    JSONObj.parse = allow(function (t) { return sanitizeParsed(HOST_JSON_PARSE(HOST_STRING(t))); });
    g.def("JSON", freezeNull(JSONObj));

    var RegExpFn = allow(function (pat, flags) {
      if (isRx(pat)) return wrapRegExp(new HOST_REGEXP(HOST_WEAKMAP_GET.call(RX_STORE, pat), flags === undefined ? undefined : HOST_STRING(flags)));
      return wrapRegExp(flags === undefined ? new HOST_REGEXP(pat === undefined ? "" : HOST_STRING(pat)) : new HOST_REGEXP(pat === undefined ? "" : HOST_STRING(pat), HOST_STRING(flags)));
    });
    RegExpFn.__new = function (args) { return RegExpFn(args[0], args[1]); };
    g.def("RegExp", freezeNull(RegExpFn));

    g.def("parseInt", allow(function (x, r) { return parseInt(x, r); }));
    g.def("parseFloat", allow(function (x) { return parseFloat(x); }));
    g.def("isNaN", allow(function (x) { return isNaN(x); }));
    g.def("isFinite", allow(function (x) { return isFinite(x); }));
    var ErrorFn = allow(function (m) { return safeError({ name: "Error", message: m === undefined ? "" : m }); });
    ErrorFn.__new = function (args) { return ErrorFn(args[0]); };
    g.def("Error", freezeNull(ErrorFn));
    var moduleObj = nullObj();
    moduleObj.exports = nullObj();
    g.def("module", moduleObj);
    g.def("exports", moduleObj.exports);

    try {
      hoist(ast.body, g);
      execList(ast.body, g);
      out.loaded = true;
    } catch (e) {
      if (e && e.limit) { out.error = "step limit"; out.timeout = true; return out; }
      if (e && e.sandbox) { out.error = HOST_STRING(e.message).slice(0, 200); return out; }
      out.error = String((e instanceof Throw ? (e.thrown && e.thrown.message) || e.thrown : (e && e.message)) || e).slice(0, 200);
      return out;
    }
    var ex = moduleObj.exports;
    if (g.has("module")) ex = g.get("module").exports;
    out.exports = ["utcDay", "windowSlice", "labelDays"].every(function (k) { return ex && ex[k] instanceof Fn; });
    assertions.forEach(function (a) {
      var ok = false;
      try {
        var f = ex[a.call];
        var got = f instanceof Fn ? callFn(f, ex, HOST_JSON_PARSE(HOST_JSON_STRINGIFY(a.args))) : undefined;
        ok = HOST_JSON_STRINGIFY(unwrap(got)) === HOST_JSON_STRINGIFY(a.expect);
      } catch (e) { if (e && e.limit) out.timeout = true; ok = false; }
      out.results.push({ id: a.id, ok: ok });
    });
    return out;
  }

  function unwrap(v) {
    if (v && typeof v === "object" && typeof v.toJSON === "function" && typeof v.getTime === "function") return v.toJSON();
    return v;
  }

  root.OperatorBenchT4Interp = { runT4: runT4 };
})(typeof window !== "undefined" ? window : globalThis);

if (typeof module !== "undefined" && module.exports) {
  module.exports = (typeof window !== "undefined" ? window : globalThis).OperatorBenchT4Interp;
}


