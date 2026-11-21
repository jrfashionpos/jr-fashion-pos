"use strict";
/* =====================================================
   JR POS - PIN HASH HELPER
   PIN আর plain text হিসেবে সেভ হয় না (salt + SHA-256 hash)।
   পুরনো plain PIN থাকলে প্রথমবার চালু হলেই স্বয়ংক্রিয়ভাবে hash-এ রূপান্তর হয়,
   তাই বিদ্যমান PIN বদলাতে হবে না।
   Synchronous বলে আগের লগইন/সেটিংস কোডের গঠন একই থাকে।
===================================================== */
(function () {
    var KEY = "jrPinSettings";
    var ROUNDS = 3000;

    var K = [
        0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
        0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
        0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
        0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
        0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
        0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
        0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
        0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    ];

    function utf8(str) {
        var out = [];
        str = unescape(encodeURIComponent(str));
        for (var i = 0; i < str.length; i++) out.push(str.charCodeAt(i));
        return out;
    }

    function sha256(bytes) {
        var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
        var l = bytes.length, bitLen = l * 8;
        bytes = bytes.slice();
        bytes.push(0x80);
        while ((bytes.length % 64) !== 56) bytes.push(0);
        for (var s = 56; s >= 0; s -= 8) bytes.push(s >= 32 ? 0 : (bitLen >>> s) & 0xff);
        var w = new Array(64);
        for (var o = 0; o < bytes.length; o += 64) {
            for (var i = 0; i < 16; i++) {
                w[i] = (bytes[o+i*4] << 24) | (bytes[o+i*4+1] << 16) | (bytes[o+i*4+2] << 8) | bytes[o+i*4+3];
            }
            for (i = 16; i < 64; i++) {
                var a15 = w[i-15], a2 = w[i-2];
                var s0 = ((a15>>>7)|(a15<<25)) ^ ((a15>>>18)|(a15<<14)) ^ (a15>>>3);
                var s1 = ((a2>>>17)|(a2<<15)) ^ ((a2>>>19)|(a2<<13)) ^ (a2>>>10);
                w[i] = (w[i-16] + s0 + w[i-7] + s1) | 0;
            }
            var a=H[0],b=H[1],c=H[2],d=H[3],e=H[4],f=H[5],g=H[6],h=H[7];
            for (i = 0; i < 64; i++) {
                var S1 = ((e>>>6)|(e<<26)) ^ ((e>>>11)|(e<<21)) ^ ((e>>>25)|(e<<7));
                var ch = (e & f) ^ (~e & g);
                var t1 = (h + S1 + ch + K[i] + w[i]) | 0;
                var S0 = ((a>>>2)|(a<<30)) ^ ((a>>>13)|(a<<19)) ^ ((a>>>22)|(a<<10));
                var maj = (a & b) ^ (a & c) ^ (b & c);
                var t2 = (S0 + maj) | 0;
                h=g; g=f; f=e; e=(d + t1) | 0; d=c; c=b; b=a; a=(t1 + t2) | 0;
            }
            H[0]=(H[0]+a)|0; H[1]=(H[1]+b)|0; H[2]=(H[2]+c)|0; H[3]=(H[3]+d)|0;
            H[4]=(H[4]+e)|0; H[5]=(H[5]+f)|0; H[6]=(H[6]+g)|0; H[7]=(H[7]+h)|0;
        }
        var res = [];
        for (i = 0; i < 8; i++) for (var sh = 24; sh >= 0; sh -= 8) res.push((H[i] >>> sh) & 0xff);
        return res;
    }

    function toHex(bytes) {
        var s = "";
        for (var i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? "0" : "") + bytes[i].toString(16);
        return s;
    }

    function derive(pin, salt) {
        var h = sha256(utf8(salt + ":" + pin));
        for (var i = 0; i < ROUNDS; i++) h = sha256(h.concat(utf8(salt)));
        return toHex(h);
    }

    function randomSalt() {
        try {
            var a = new Uint8Array(16);
            (window.crypto || window.msCrypto).getRandomValues(a);
            return toHex(Array.prototype.slice.call(a));
        } catch (e) {
            return toHex(sha256(utf8(String(Date.now()) + Math.random())));
        }
    }

    function same(a, b) {
        a = String(a); b = String(b);
        if (a.length !== b.length) return false;
        var r = 0;
        for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
        return r === 0;
    }

    var api = {
        /* নতুন PIN-এর জন্য {pinHash, pinSalt, pin:""} */
        make: function (pin) {
            var salt = randomSalt();
            return { pinHash: derive(String(pin), salt), pinSalt: salt, pin: "" };
        },
        /* PIN সেট করা আছে কিনা (hash বা পুরনো plain) */
        has: function (settings) {
            if (!settings) return false;
            if (settings.pinHash && settings.pinSalt) return true;
            return /^\d{4,6}$/.test(String(settings.pin || ""));
        },
        verify: function (pin, settings) {
            if (!settings) return false;
            if (settings.pinHash && settings.pinSalt) {
                return same(derive(String(pin), String(settings.pinSalt)), settings.pinHash);
            }
            return same(String(pin), String(settings.pin || ""));
        },
        /* পুরনো plain PIN থাকলে hash-এ রূপান্তর */
        migrate: function () {
            try {
                var raw = localStorage.getItem(KEY);
                if (!raw) return;
                var s = JSON.parse(raw);
                if (!s || typeof s !== "object") return;
                if (!(s.pinHash && s.pinSalt) && /^\d{4,6}$/.test(String(s.pin || ""))) {
                    var m = api.make(String(s.pin));
                    s.pinHash = m.pinHash; s.pinSalt = m.pinSalt; s.pin = "";
                    localStorage.setItem(KEY, JSON.stringify(s));
                }
            } catch (e) { console.warn("PIN migrate skipped", e); }
        }
    };

    window.JRPin = api;
    api.migrate();
})();
