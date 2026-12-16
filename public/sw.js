/* ZingoDelivery service worker — Web Push only (no offline caching).
 * Push payloads should include a role-appropriate `url`; the root storefront
 * is the safe fallback so a customer push never opens the rider app. */
self.addEventListener("install", function () {
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", function (event) {
  var payload = {
    title: "ZingoDelivery",
    body: "You have a delivery update.",
    url: "/",
    tag: "zingo",
  };
  try {
    var data = event.data ? event.data.json() : null;
    if (data) {
      payload = Object.assign(payload, data);
    }
  } catch (e) {
    try {
      payload.body = event.data.text();
    } catch (e2) {
      /* keep the default copy */
    }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/images/zingo-icon-192.png",
      badge: "/images/zingo-icon-192.png",
      tag: payload.tag,
      data: { url: payload.url },
    })
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var url =
    (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(function (clientList) {
        for (var i = 0; i < clientList.length; i++) {
          var client = clientList[i];
          if ("focus" in client) {
            if ("navigate" in client) {
              client.navigate(url);
            }
            return client.focus();
          }
        }
        return self.clients.openWindow(url);
      })
  );
});
