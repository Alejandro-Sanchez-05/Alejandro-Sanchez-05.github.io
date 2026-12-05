/* api.js: the ONE place the front end talks to data.
   TODAY: a localStorage mock, so every page works without a server.
   LATER: replace each function body with a fetch('/api/...') call (endpoints are listed in API.md).
   Every function returns a Promise and throws Error(userMessage) on failure, so the pages won't need to change. */
(function () {
  var NS = 'jg:';
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(NS + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch (e) {} },
    keys: function (prefix) { var out = [], i, k; try { for (i = 0; i < localStorage.length; i++) { k = localStorage.key(i); if (k.indexOf(NS + prefix) === 0) out.push(k.slice(NS.length)); } } catch (e) {} return out; }
  };
  var uid = function () { return Math.random().toString(36).slice(2, 10); };
  function fail(msg) { var e = new Error(msg); e.userMessage = msg; throw e; }

  // DEMO ONLY. Real password hashing (argon2/bcrypt) and sessions must live on the server.
  function hash(s) {
    if (!(window.crypto && crypto.subtle)) return Promise.resolve('x' + btoa(unescape(encodeURIComponent(s))));
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then(function (b) {
      return Array.from(new Uint8Array(b)).map(function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    });
  }

  // Sample threads (replace with database rows later). Replies are [author, body] pairs.
  var SEED = {};
  function seed(id, title, author, body, replies) {
    SEED[id] = { id: id, title: title, author: author, category: 'Discussion', body: body,
      replies: replies.map(function (r) { return { author: r[0], body: r[1] }; }) };
  }
  seed('silksong', 'Silksong was just okay', 'NeedleNovice', "I'm so tired of people glazing the hell out of Silksong when it was deadass just okay.", [['BugCollector', 'Hard disagree, the boss design alone carries it for me.'], ['PogoPete', 'Act 3 is where it lost me too, honestly.']]);
  seed('subnautica2', 'Is Subnautica 2 cooked?', 'DeepDiver', "Idk if y'all heard, but apprantely Unknown Worlds' parent company put out a statement talking abot how they're pretty much an AI company now. That's probably gonna affect the game, right?", [['SeamothSam', "The studio says the game is untouched, but I'll wait for the reviews."], ['KelpKing', 'Worried about the art direction more than anything.']]);
  seed('dispatch', 'Dispatch girls', 'HeroHotline', 'Invisigal or Blonde Blazer, are debate as old as time', [['SeniorDispatcher', "Invisigal, and it's not even close."], ['PhoenixFan', 'Blonde Blazer. Fight me.']]);
  seed('balancers', 'The Balancers are so sick!', 'Nightfarer77', 'The Nightrein team cooked so good! The Balancers are such a cool multi-boss without feeling like an utter gankfest.', [['SoloQueue', 'The second phase caught me completely off guard, loved it.'], ['RuneBearer', 'Best boss in the game so far imo.']]);
  seed('heroics', 'New Heroics', 'CardShark', "Dude, the new Clash cards are so bad, talk about pay to win bs. I guess cards like Mega Knight weren't strong enough and they decided to add something even jucier.", [['F2PForever', 'Been saying this since the last balance patch.'], ['LadderClimber', 'You can still get to top ladder without them, just slower.']]);
  seed('bg3', "Baldur's Gate crashing", 'DurgeEnjoyer', "They really have to fix all the bugs with act 3, but it's still way better than launch I guess.", [['TavFan', 'Lowering shadows to medium fixed most of the crashes for me.'], ['Gale4Life', 'Save often. Seriously.']]);
  seed('demonssouls', "What do we think about the Demon's Souls remake?", 'BoletariaBound', 'Ngl, I think this is the textbook definition of a remake, new textures, same exact design, really just a quality remake.', [['TendencyTom', "That's exactly what I wanted from it, nothing more."], ['OldSchoolSoul', 'Would have loved a few new areas, but fair.']]);
  seed('deadspace', 'New Deadspace remake in a couple of months', 'NecroMorph', "I don't think I really trust EA with this one.", [['IshimuraFan', 'The first trailer looked good though, cautiously hopeful.'], ['Engineer_Clarke', 'Remember what they did to the sequels.']]);
  seed('sekiro', 'Do you guys think a Sekiro DLC will come this year?', 'WolfOfAshina', "It got GOTY last year, so I'm assuming Miyazaki's planning on releasing Way of Tomoe later this year.", [['ShinobiSteve', "I'll believe it when I see a teaser."], ['GenichiroGuy', 'Please let there be a new final boss.']]);

  function needUser() { var u = auth.user(); if (!u) fail('Please sign in first.'); return u; }
  // Anonymous users may post and comment, but not too fast. (Mock only: a real server must rate-limit by IP and add a CAPTCHA.)
  function anonGuard(u) {
    if (u) return;
    var k = 'lastAnon:' + anonId();
    if (Date.now() - store.get(k, 0) < 30000) fail('Please wait 30 seconds between anonymous posts.');
    store.set(k, Date.now());
  }
  // Anonymous ID: random, created the first time someone posts without an account, and kept in this browser.
  // It is stored with every anonymous post and comment but NEVER sent to the pages (see decorate/get below).
  // Caveat: clearing browser data gives a new ID, so a real server must ALSO identify anonymous posters itself
  // (see "Anonymous IDs and moderation" in API.md) and enforce limits and bans there.
  function anonId() {
    var id = store.get('anonId', null);
    if (!id) {
      var b = new Uint8Array(8), i;
      if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(b); else for (i = 0; i < 8; i++) b[i] = Math.floor(Math.random() * 256);
      id = Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
      store.set('anonId', id);
    }
    return id;
  }
  // What other visitors see: a short tag that is different in every thread, so people can tell anonymous posters
  // apart within a thread but can't follow one person across the site. Moderators use the full ID.
  function publicTag(anon, threadId) {
    var h = 2166136261, s = anon + ':' + threadId, i;
    for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return ('00000000' + h.toString(16)).slice(-8).slice(0, 6).toUpperCase();
  }
  function isOpReply(p, r) { return !!((r.anon && p.anon && r.anon === p.anon) || (r.author && r.author === p.author)); }
  function start(u) { var s = { id: u.id, username: u.username }; store.set('session', s); return Promise.resolve(s); }
  var clean = function (s) { return (s || '').trim(); };

  var auth = {   // later: POST /api/auth/signup, /signin, /signout and GET /api/me
    user: function () { return store.get('session', null); },
    signUp: function (f) {
      var name = clean(f.username), email = clean(f.email).toLowerCase(), users = store.get('users', []);
      if (!/^[A-Za-z0-9_]{3,20}$/.test(name)) fail('Usernames are 3 to 20 letters, numbers or underscores.');
      if (!/^\S+@\S+\.\S+$/.test(email)) fail('Enter a valid email address.');
      if ((f.password || '').length < 8) fail('Passwords need at least 8 characters.');
      if (users.some(function (u) { return u.email === email; })) fail('An account with that email already exists.');
      if (users.some(function (u) { return u.username.toLowerCase() === name.toLowerCase(); })) fail('That username is taken.');
      return hash(f.password).then(function (h) {
        var u = { id: uid(), username: name, email: email, pw: h, joined: Date.now() };
        users.push(u); store.set('users', users); return start(u);
      });
    },
    signIn: function (f) {
      var email = clean(f.email).toLowerCase();
      return hash(f.password || '').then(function (h) {
        var u = store.get('users', []).filter(function (x) { return x.email === email && x.pw === h; })[0];
        if (!u) fail('Email or password is incorrect.');
        return start(u);
      });
    },
    signOut: function () { store.set('session', null); }
  };

  // Placeholder scores, communities and ages (hours) for the sample threads.
  var META = { silksong: [128, 'Discussion', 6], subnautica2: [342, 'News', 3], dispatch: [96, 'Off-topic', 20], balancers: [57, 'Discussion', 9],
    heroics: [211, 'Discussion', 30], bg3: [44, 'Help', 50], demonssouls: [73, 'Discussion', 100], deadspace: [158, 'News', 72], sekiro: [89, 'Discussion', 140] };
  Object.keys(META).forEach(function (id) { var m = META[id]; SEED[id].baseScore = m[0]; SEED[id].category = m[1]; SEED[id].created = Date.now() - m[2] * 36e5; });

  function find(id) { return store.get('posts', []).filter(function (x) { return x.id === id; })[0] || SEED[id] || null; }
  // Adds the live numbers: score (votes), this user's vote, and comment count.
  function decorate(p) {
    var v = store.get('votes:' + p.id, {}), sum = 0, k, u = auth.user();
    for (k in v) sum += v[k];
    var d = Object.assign({}, p, { score: (p.baseScore || 0) + sum, myVote: u ? (v[u.username] || 0) : 0,
      comments: (p.replies || []).length + store.get('replies:' + p.id, []).length });
    delete d.anon;   // the real anonymous ID never leaves the data layer
    d.tag = p.anon ? publicTag(p.anon, p.id) : null;
    return d;
  }

  var posts = {   // later: GET /api/posts?sort=&category=&q=, POST /api/posts/:id/vote, GET /api/posts/:id, POST /api/posts, POST /api/posts/:id/replies
    feed: function (o) {
      o = o || {}; var q = clean(o.q).toLowerCase();
      var all = Object.keys(SEED).map(function (k) { return SEED[k]; }).concat(store.get('posts', [])).map(decorate).filter(function (p) {
        return (!o.category || p.category === o.category) && (!q || (p.title + ' ' + p.body).toLowerCase().indexOf(q) > -1);
      });
      var hrs = function (p) { return (Date.now() - p.created) / 36e5; };
      var rank = {
        'new': function (a, b) { return b.created - a.created; },
        top: function (a, b) { return b.score - a.score; },
        hot: function (a, b) { return b.score / Math.pow(hrs(b) + 2, 1.5) - a.score / Math.pow(hrs(a) + 2, 1.5); }
      };
      return Promise.resolve(all.sort(rank[o.sort] || rank.hot));
    },
    vote: function (id, dir) {   // sets this user's vote (1, -1, or 0 to clear). One vote per user per post; safe to repeat
      var u = needUser(), p = find(id); if (!p) fail('That post no longer exists.');
      dir = dir > 0 ? 1 : dir < 0 ? -1 : 0;
      var v = store.get('votes:' + id, {});
      if (!dir) delete v[u.username]; else v[u.username] = dir;
      store.set('votes:' + id, v);
      return Promise.resolve(decorate(p));
    },
    listCreated: function () { return Promise.resolve(store.get('posts', [])); },
    get: function (id) {
      var p = find(id); if (!p) return Promise.resolve(null);
      var d = decorate(p);
      d.replies = (p.replies || []).concat(store.get('replies:' + id, [])).map(function (r, i) {
        return { cid: id + '#' + i, author: r.author, body: r.body, created: r.created, tag: r.anon ? publicTag(r.anon, id) : null, isOp: isOpReply(p, r) };
      });
      return Promise.resolve(d);
    },
    create: function (f) {
      var u = auth.user(), t = clean(f.title), b = clean(f.body);   // signed out = anonymous
      if (t.length < 5) fail('Give your post a title (at least 5 characters).');
      if (b.length < 10) fail('Write a little more (at least 10 characters).');
      anonGuard(u);
      var p = { id: uid(), title: t, category: f.category || 'Discussion', body: b, author: u ? u.username : null, anon: u ? undefined : anonId(), created: Date.now(), baseScore: 0, replies: [] };
      var all = store.get('posts', []); all.unshift(p); store.set('posts', all);
      if (u) { var v = {}; v[u.username] = 1; store.set('votes:' + p.id, v); }   // like Reddit, you start with an upvote on your own post (anonymous posters can't vote)
      return Promise.resolve(decorate(p));
    },
    reply: function (id, f) {
      var u = auth.user(), b = clean(f.body);
      if (!b) fail('Write something first.');
      anonGuard(u);
      var r = store.get('replies:' + id, []), x = { author: u ? u.username : null, anon: u ? undefined : anonId(), body: b, created: Date.now() };
      r.push(x); store.set('replies:' + id, r);
      return Promise.resolve({ cid: id + '#' + (((find(id) || {}).replies || []).length + r.length - 1), author: x.author, body: b, created: x.created, tag: x.anon ? publicTag(x.anon, id) : null, isOp: isOpReply(find(id) || {}, x) });
    }
  };

  var videos = {   // later: GET /api/videos and POST /api/videos (multipart upload, ideally straight to object storage)
    listCreated: function () { return Promise.resolve(store.get('videos', [])); },
    create: function (f) {
      var u = needUser(), t = clean(f.title);
      if (t.length < 3) fail('Give your video a title (at least 3 characters).');
      if (!f.fileName) fail('Choose a video file.');
      var v = { id: uid(), title: t, description: clean(f.description), fileName: f.fileName, author: u.username, created: Date.now() };
      var all = store.get('videos', []); all.unshift(v); store.set('videos', all);
      return Promise.resolve(v);   // demo: only the details are saved, the file itself is not
    }
  };


  // Sample listings (replace with database rows later).
  var PRODUCTS = [
    { id: 'luigis-mansion', title: "Luigi's Mansion: Dark Moon", price: 40, platform: 'Nintendo 3DS', format: 'Game cartridge', region: 'North America (ESRB rated)', rating: 'E (Everyone)', condition: 'Used', included: 'Game and case, as pictured', image: 'images/Luago.jpg', seller: 'Just Games',
      about: "Luigi's Mansion: Dark Moon (2013) is a ghost-hunting adventure from Next Level Games. Luigi explores five haunted mansions mission by mission, armed with a flashlight and the Poltergust vacuum. The game also includes a multiplayer mode.",
      notes: "This is a full copy of Luigi's Mansion: Dark Moon, or 2 depending on your region, I lost my 3ds a while ago, so I can't really use it anyways." },
    { id: 'psp', title: 'PlayStation Portable', price: 80, platform: 'Sony PSP', format: 'Handheld console', condition: 'Fair', included: 'Console only, no charger', image: 'images/psp.jpg', seller: 'Just Games',
      about: "Sony's PlayStation Portable is a handheld console that plays UMD games and can also handle music and video. This listing is for the console only.",
      notes: 'An old psp I found in my garage, no charger included, and fair condition at best, acceptable at worst.' },
    { id: 'lego-star-wars', title: 'Lego Star Wars: The Complete Saga', price: 45, platform: 'Xbox 360', format: 'Game disc', region: 'North America (ESRB rated)', rating: 'E10+ (Everyone 10+)', condition: 'Used', included: 'Game and case, as pictured', image: 'images/collection.jpg', seller: 'Just Games',
      about: 'LEGO Star Wars: The Complete Saga combines the prequel and original trilogy games, letting you play through all six films as LEGO characters, solo or in co-op. This copy is the Platinum Family Hits release shown on the cover.',
      notes: 'A total classic for the Xbox 360, a must buy for anyone that knows good games.' },
    { id: 'batman-arkham-asylum', title: 'Batman: Arkham Asylum', price: 60, platform: 'PlayStation 3', format: 'Blu-ray disc', region: 'North America (ESRB rated)', rating: 'T (Teen)', condition: 'Used', included: 'Game and case, as pictured', image: 'images/Batman.jpg', seller: 'Just Games',
      about: "Batman: Arkham Asylum (2009) is Rocksteady's stealth and combat adventure set on Arkham Island. This is the Game of the Year Edition (Greatest Hits), which the cover lists as including extra challenge maps, among them the Play as the Joker maps.",
      notes: "The game that began the renaissance for superhero games and started Rocksteady's generational run that lasted until 2015." },
    { id: 'nes-remix-pack', title: 'NES Remix Pack', price: 20, platform: 'Wii U', format: 'Game disc', region: 'North America (ESRB rated)', rating: 'E (Everyone)', condition: 'Used', included: 'Game and case, as pictured', image: 'images/Bad.jpg', seller: 'Just Games',
      about: 'NES Remix Pack for Wii U bundles NES Remix and NES Remix 2: short challenges built from classic NES games, remixed with twists.',
      notes: 'A fun little game for the Wii U I found rotting in a drawer in my room.' }
  ];
  var products = {   // later: GET /api/products, GET /api/products/:id, POST /api/products/:id/inquiries
    listCreated: function () { return Promise.resolve(store.get('listings', [])); },
    list: function () { return Promise.resolve(store.get('listings', []).concat(PRODUCTS)); },
    get: function (id) { return Promise.resolve(store.get('listings', []).concat(PRODUCTS).filter(function (p) { return p.id === id; })[0] || null); },
    create: function (f) {   // sign-in required: anonymous users can't list games
      var u = needUser(), t = clean(f.title), price = parseFloat(f.price);
      if (t.length < 3) fail('Give the listing a title (at least 3 characters).');
      if (!clean(f.platform)) fail('Say which platform it is for.');
      if (!isFinite(price) || price < 0) fail('Enter a valid price.');
      if (clean(f.description).length < 10) fail('Add a short description (at least 10 characters).');
      var p = { id: uid(), title: t, price: Math.round(price * 100) / 100, platform: clean(f.platform), condition: f.condition || 'Used', image: null, seller: u.username, about: '', notes: clean(f.description), created: Date.now() };
      var all = store.get('listings', []); all.unshift(p); store.set('listings', all);
      return Promise.resolve(p);   // demo: no photo is stored
    },
    inquire: function (id, f) {
      var u = needUser(), m = clean(f.message);
      if (m.length < 10) fail('Write a short message (at least 10 characters).');
      var all = store.get('inquiries', []); all.push({ id: uid(), productId: id, from: u.username, message: m, created: Date.now() });
      store.set('inquiries', all);
      return Promise.resolve(true);   // demo: nothing is delivered to the seller yet
    }
  };

  var account = {   // later: GET /api/me/overview. Sign-in required, and it must only ever return the caller's own data.
    overview: function () {
      var u = needUser(), rec = store.get('users', []).filter(function (x) { return x.id === u.id; })[0] || {};
      var newest = function (x, y) { return y.created - x.created; };
      var mine = store.get('posts', []).filter(function (p) { return p.author === u.username; }).map(decorate).sort(newest), comments = [];
      store.keys('replies:').forEach(function (k) {
        var pid = k.slice(8), p = find(pid);
        store.get(k, []).forEach(function (r) { if (r.author === u.username) comments.push({ postId: pid, postTitle: p ? p.title : '(deleted post)', body: r.body, created: r.created }); });
      });
      return Promise.resolve({ user: { username: u.username, joined: rec.joined || null }, posts: mine, comments: comments.sort(newest),
        listings: store.get('listings', []).filter(function (l) { return l.seller === u.username; }),
        videos: store.get('videos', []).filter(function (v) { return v.author === u.username; }),
        points: mine.reduce(function (n, p) { return n + p.score; }, 0) });
    }
  };

  var REASONS = ['Spam', 'Harassment or bullying', 'Hate or abusive content', 'Illegal content', 'Something else'];
  var reports = {   // later: POST /api/reports (anyone may report, rate-limited). Moderators read them through admin endpoints (see API.md).
    create: function (f) {
      var u = auth.user(), me = u ? 'u:' + u.username : 'a:' + anonId(), post = find(f.postId), target, text, tid = String(f.targetId);
      if (f.type !== 'post' && f.type !== 'comment') fail('Nothing to report.');
      if (REASONS.indexOf(f.reason) < 0) fail('Choose a reason for your report.');
      if (!post) fail('That content no longer exists.');
      if (f.type === 'post') { target = post; text = post.title + '\n' + post.body; }
      else {
        target = (post.replies || []).concat(store.get('replies:' + f.postId, []))[parseInt(tid.split('#')[1], 10)];
        if (!target) fail('That content no longer exists.');
        text = target.body;
      }
      if ((u && target.author === u.username) || (!u && target.anon && target.anon === anonId())) fail("You can't report your own " + f.type + '.');
      var all = store.get('reports', []), now = Date.now();
      if (all.some(function (r) { return r.reporter === me && r.targetId === tid; })) fail('You already reported this.');
      if (all.filter(function (r) { return r.reporter === me && now - r.created < 600000; }).length >= 5) fail('You are reporting too quickly. Please try again in a few minutes.');
      // The real author and private anonymous ID of the reported content are saved so moderators can act even if it is deleted.
      all.push({ id: uid(), type: f.type, postId: f.postId, targetId: tid, reason: f.reason, details: clean(f.details).slice(0, 500), reporter: me,
        reported: { author: target.author || null, anon: target.anon || null, text: text.slice(0, 500) }, created: now, status: 'open' });
      store.set('reports', all);
      return { ok: true };
    }
  };

  // Every public function returns a Promise, and errors always arrive as rejections (never as an immediate throw),
  // so the pages can rely on .catch() to show a message. auth.user and auth.signOut stay synchronous on purpose.
  function promisify(obj) {
    Object.keys(obj).forEach(function (k) {
      if (k === 'user' || k === 'signOut') return;
      var fn = obj[k];
      obj[k] = function () { try { return Promise.resolve(fn.apply(obj, arguments)); } catch (e) { return Promise.reject(e); } };
    });
  }
  [auth, posts, videos, products, account, reports].forEach(promisify);

  window.API = { auth: auth, posts: posts, videos: videos, products: products, account: account, reports: reports };
})();
