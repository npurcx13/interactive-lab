/* =========================================================
   js/modules/music.js - 展区二 · 氛围感音乐频谱视图生命周期绑定
   ========================================================= */
(function (global) {
  const Lab = global.InteractiveLab;

  Lab.register('music', {
    init() {},
    mount() {
      if (Lab.audio && typeof Lab.audio.onShow === 'function') Lab.audio.onShow();
    },
    unmount() {
      if (Lab.audio && typeof Lab.audio.pauseVisualizer === 'function') Lab.audio.pauseVisualizer();
    },
    resize() {
      if (Lab.audio && typeof Lab.audio.resize === 'function') Lab.audio.resize();
    }
  });
})(window);
