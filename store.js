/* KvK Signup — storage. One small interface over two backends:
   - Firebase Realtime Database (shared, live) when config.js has a config
   - localStorage (this device only) otherwise, so the app can be tried and tested without any setup
   Paths are relative to one kingdom: k/<code>/...  */
(function () {
  'use strict';
  var FB_VER = '10.12.2';

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = src; s.onload = res;
      s.onerror = function () { rej(new Error('Could not load ' + src)); };
      document.head.appendChild(s);
    });
  }

  function LocalStore(code) {
    var KEY = 'kvk-local-' + code, watchers = [];
    function read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
    function at(tree, path) {
      var cur = tree;
      path.split('/').filter(Boolean).forEach(function (p) { cur = cur == null ? undefined : cur[p]; });
      return cur === undefined ? null : cur;
    }
    function fire() { var t = read(); watchers.forEach(function (w) { w.cb(at(t, w.path)); }); }
    window.addEventListener('storage', function (e) { if (e.key === KEY) fire(); });
    return {
      live: false,
      init: function () {
        var uid = localStorage.getItem('kvk-local-uid');
        if (!uid) { uid = 'u' + Math.random().toString(36).slice(2, 12); localStorage.setItem('kvk-local-uid', uid); }
        return Promise.resolve(uid);
      },
      watch: function (path, cb) { watchers.push({ path: path, cb: cb }); cb(at(read(), path)); },
      set: function (path, val) {
        var t = read(), parts = path.split('/').filter(Boolean), cur = t;
        for (var i = 0; i < parts.length - 1; i++) {
          if (cur[parts[i]] == null || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
          cur = cur[parts[i]];
        }
        var last = parts[parts.length - 1];
        if (val === null || val === undefined) delete cur[last]; else cur[last] = JSON.parse(JSON.stringify(val));
        localStorage.setItem(KEY, JSON.stringify(t));
        fire();
        return Promise.resolve();
      },
      dump: function () { return read(); }
    };
  }

  function FireStore(code, config) {
    var db, base;
    return {
      live: true,
      init: function () {
        var g = 'https://www.gstatic.com/firebasejs/' + FB_VER + '/';
        return loadScript(g + 'firebase-app-compat.js')
          .then(function () { return Promise.all([loadScript(g + 'firebase-auth-compat.js'), loadScript(g + 'firebase-database-compat.js')]); })
          .then(function () {
            firebase.initializeApp(config);
            return firebase.auth().signInAnonymously();
          }).then(function (cred) {
            db = firebase.database(); base = db.ref('k/' + code);
            return cred.user.uid;
          });
      },
      watch: function (path, cb) {
        base.child(path).on('value', function (snap) { cb(snap.val()); }, function () { cb(null); });
      },
      set: function (path, val) { return base.child(path).set(val === undefined ? null : val); },
      // The free database plan allows 100 pages connected at once. A page left in the background lets go of its place
      // and takes it back (with fresh data) when the person returns. keep() says when a hidden page must stay connected.
      rest: function (keep) {
        var timer = null;
        document.addEventListener('visibilitychange', function () {
          clearTimeout(timer);
          if (document.hidden) timer = setTimeout(function () { if (document.hidden && !(keep && keep())) db.goOffline(); }, 90000);
          else db.goOnline();
        });
      },
      dump: null
    };
  }

  window.KvkStore = function (code) {
    return window.KVK_FIREBASE ? FireStore(code, window.KVK_FIREBASE) : LocalStore(code);
  };
})();
