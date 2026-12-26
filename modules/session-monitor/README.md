# Session monitor (Android)

One `specialUse` foreground service (PI-01). It runs only while a focus, night or nap is active and
shows one silent notification.

- **Facts:** screen on/off, unlock, the class of the open app (`own`, `home`, `blocked`, `allowed`,
  `never`, `other`), calls, passes, heartbeats, shutdown and restart. App names are never written down.
- **Restart:** the plan and the facts are in device-protected storage, so recording goes on before the
  first unlock. Lists with app names stay in normal private storage.
- **No special access:** without usage access, "our app is not in front" is all it knows, and it still works.
- **Not verified yet:** FC-9 (does the phone brand stop the service overnight) needs overnight runs on
  real phones from several brands.
