/*
FILE: public/js/shop/media-focus.js
PURPOSE: One video at a time on the shop home page. A video the customer starts (the "Videos" section) has priority:
         it pauses every other video, and the top slider video stays paused until the customer's video is paused or ended.
         The slider asks isCustomerVideoPlaying() before it plays, and listens with onMediaFocusChange() to resume.
*/
const playing = new Set();
const listeners = new Set();
const notify = () => listeners.forEach(fn => { try { fn(); } catch { /* a listener must never break the player */ } });

export const isCustomerVideoPlaying = () => playing.size > 0;

/** fn() is called whenever a customer video starts or stops. Returns a function that removes the listener. */
export function onMediaFocusChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/** video = a <video> the customer controls. Starting it pauses the other customer videos. */
export function trackCustomerVideo(video, group = document) {
  video.addEventListener('play', () => {
    group.querySelectorAll('video.lp-video-file').forEach(v => { if (v !== video && !v.paused) v.pause(); });
    playing.add(video); notify();
  });
  const stop = () => { if (playing.delete(video)) notify(); };
  video.addEventListener('pause', stop);
  video.addEventListener('ended', stop);
  video.addEventListener('emptied', stop);
  return video;
}
