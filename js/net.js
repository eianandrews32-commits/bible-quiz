/* Party connection.
   The site is plain static files, so phones talk to each other through free public
   MQTT message relays. Two relays are used at once so a party keeps going if one drops.
   The leader publishes the game snapshot (kept by the relay for late joiners);
   players publish small actions (join, answer, gift pick). Nothing private is sent:
   only nicknames, avatars and answers. */
window.BQNet = (function () {
  "use strict";
  const BROKERS = ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt"];
  const PREFIX = "biblequiz/v1/";

  function available() { return typeof mqtt !== "undefined" && typeof mqtt.connect === "function"; }

  class Net {
    /* role: "host" or "player".  on: {state(msg), action(msg), status(connectedCount)} */
    constructor(code, role, on) {
      this.code = code;
      this.role = role;
      this.on = on || {};
      this.clients = [];
      this.closed = false;
      this.sTopic = PREFIX + code + "/state";
      this.aTopic = PREFIX + code + "/act";
    }

    open() {
      const self = this;
      BROKERS.forEach(function (url) {
        let c;
        try {
          c = mqtt.connect(url, {
            clientId: "bq_" + Math.random().toString(36).slice(2, 12),
            keepalive: 30, reconnectPeriod: 2500, connectTimeout: 9000, clean: true
          });
        } catch (e) { return; }
        c.on("connect", function () {
          c.subscribe(self.role === "host" ? [self.aTopic, self.sTopic] : [self.sTopic], { qos: 0 });
          self.status();
        });
        c.on("close", function () { self.status(); });
        c.on("error", function () { /* the client retries by itself */ });
        c.on("message", function (topic, payload) {
          if (self.closed) return;
          const text = payload.toString();
          if (!text) return;
          let m;
          try { m = JSON.parse(text); } catch (e) { return; }
          if (!m || typeof m !== "object") return;
          if (topic === self.sTopic) { if (self.on.state) self.on.state(m); }
          else if (topic === self.aTopic) { if (self.on.action) self.on.action(m); }
        });
        self.clients.push(c);
      });
    }

    up() { return this.clients.filter(function (c) { return c.connected; }).length; }
    status() { if (!this.closed && this.on.status) this.on.status(this.up()); }

    pub(topic, text, opts) {
      this.clients.forEach(function (c) {
        if (c.connected) { try { c.publish(topic, text, opts); } catch (e) { /* dropped; the next heartbeat resends */ } }
      });
    }
    sendState(s) { this.pub(this.sTopic, JSON.stringify(s), { qos: 0, retain: true }); }
    sendAction(a) { this.pub(this.aTopic, JSON.stringify(a), { qos: 0 }); }

    /* farewell: tell players the party is over and wipe the stored snapshot */
    close(farewell) {
      if (this.closed) return;
      if (farewell) {
        this.pub(this.sTopic, JSON.stringify(farewell), { qos: 0 });
        this.pub(this.sTopic, "", { qos: 0, retain: true });
      }
      this.closed = true;
      const clients = this.clients;
      setTimeout(function () { clients.forEach(function (c) { try { c.end(true); } catch (e) { /* already gone */ } }); }, farewell ? 500 : 0);
    }
  }

  return { Net: Net, available: available };
})();
