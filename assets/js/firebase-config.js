const firebaseConfig = {
  apiKey: "AIzaSyAfr8zFFJSsV3dDnnE7iY46lzbnosM-55U",
  authDomain: "https://firebaseapp.com",
  projectId: "sikamer",
  storageBucket: "sikamer.firebasestorage.app",
  messagingSenderId: "62669137767",
  appId: "1:62669137767:web:sikamerapp"
};

let auth = null;
let db = null;

window.firebaseReady = new Promise(resolve => {
  const cdnBase = "https://gstatic.com" + "/firebasejs/10.12.2/";
  const scripts = [
    cdnBase + "firebase-app-compat.js",
    cdnBase + "firebase-auth-compat.js",
    cdnBase + "firebase-firestore-compat.js"
  ];

  let idx = 0;
  function loadNext() {
    if (idx >= scripts.length) {
      if (typeof firebase !== "undefined") {
        if (!firebase.apps.length) {
          firebase.initializeApp(firebaseConfig);
        }
        auth = firebase.auth();
        db = firebase.firestore();
      }
      resolve();
      return;
    }
    const s = document.createElement("script");
    s.src = scripts[idx++];
    s.onload = loadNext;
    s.onerror = loadNext;
    document.head.appendChild(s);
  }
  loadNext();
});
