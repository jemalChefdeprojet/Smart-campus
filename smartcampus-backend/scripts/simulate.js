// Simule les capteurs du campus : node scripts/simulate.js
const mqtt = require('mqtt');

const client = mqtt.connect('mqtt://localhost:1883');

const rooms = ['salle-101', 'salle-102', 'amphi-a'];
const zones = [
  { code: 'parking-nord', capacity: 40 },
  { code: 'parking-sud', capacity: 25 },
];

// État simulé : présence et éclairage par salle, places occupées par parking
const state = {};
for (const room of rooms) state[room] = { presence: Math.random() < 0.5 ? 1 : 0, light: 1 };
const parking = {};
for (const zone of zones) parking[zone.code] = Math.floor(zone.capacity * 0.6);

const rnd = (min, max) => +(min + Math.random() * (max - min)).toFixed(1);
const publish = (topic, value) => client.publish(topic, JSON.stringify({ value }));

client.on('connect', () => {
  console.log('Simulateur connecté, envoi toutes les 3 secondes (Ctrl+C pour arrêter)');
  setInterval(() => {
    for (const room of rooms) {
      const s = state[room];
      if (Math.random() < 0.15) s.presence = s.presence ? 0 : 1; // quelqu'un entre ou sort
      if (Math.random() < 0.15) s.light = s.light ? 0 : 1; // éclairage allumé ou éteint
      const power = 150 + (s.light ? 400 : 0) + (s.presence ? 1200 : 0) + rnd(0, 1500);

      publish(`campus/${room}/temp`, rnd(22, 34)); // °C
      publish(`campus/${room}/hum`, rnd(40, 85)); // %
      publish(`campus/${room}/energy`, Math.round(power)); // W
      publish(`campus/${room}/light`, s.light); // 0 ou 1
      publish(`campus/${room}/presence`, s.presence); // 0 ou 1
    }

    for (const zone of zones) {
      const delta = Math.floor(Math.random() * 7) - 3; // -3 à +3 places
      parking[zone.code] = Math.min(zone.capacity, Math.max(0, parking[zone.code] + delta));
      publish(`parking/${zone.code}/occupied`, parking[zone.code]);
    }
  }, 3000);
});

client.on('error', (err) => console.error('Erreur MQTT :', err.message));