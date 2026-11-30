// src/utils/polyline.js
//
// Encodeur d'encoded polyline (Google, précision 5) — l'inverse du décodeur
// de js/map.js. Prend des points { lat, lng }.
function encodePolyline(points) {
  let prevLat = 0;
  let prevLng = 0;
  let out = "";
  const enc = (value) => {
    let v = value < 0 ? ~(value << 1) : value << 1;
    let s = "";
    while (v >= 0x20) {
      s += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    return s + String.fromCharCode(v + 63);
  };
  for (const p of points) {
    const lat = Math.round(p.lat * 1e5);
    const lng = Math.round(p.lng * 1e5);
    out += enc(lat - prevLat) + enc(lng - prevLng);
    prevLat = lat;
    prevLng = lng;
  }
  return out;
}

module.exports = { encodePolyline };
