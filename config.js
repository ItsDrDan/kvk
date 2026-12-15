/* Firebase settings for the live shared list.
   While this is null the app runs in "this device only" mode: everything is saved in this browser and nothing is shared.
   To go live, paste the config object from the Firebase console (Project settings → Your apps → Web app), for example:

   window.KVK_FIREBASE = {
     apiKey: "…", authDomain: "….firebaseapp.com", databaseURL: "https://…-default-rtdb.firebaseio.com",
     projectId: "…", appId: "…"
   };

   These values are safe to publish: access is controlled by firebase-rules.json, not by hiding them. */
// Project "kvk-signup" (separate from the class games' project, finalboss-classgame).
window.KVK_FIREBASE = {
  apiKey: "AIzaSyCzvzFWFovAOfrMLMVyKlhxzIFLYT5N1tc",
  authDomain: "kvk-signup-d6fda.firebaseapp.com",
  databaseURL: "https://kvk-signup-d6fda-default-rtdb.firebaseio.com",
  projectId: "kvk-signup-d6fda",
  appId: "1:943071073768:web:9243aea88127c6930b805d"
};
