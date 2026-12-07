(function () {
  if (!window.AndroidSave) return;   // sirf Android app me chalega

  function blobToSave(blob, name) {
    const r = new FileReader();
    r.onloadend = function () {
      AndroidSave.saveFile(
        String(r.result).split(',')[1],
        name || 'file',
        blob.type || 'application/octet-stream'
      );
    };
    r.readAsDataURL(blob);
  }

  function saveFromUrl(url, name) {
    fetch(url).then(function (r) { return r.blob(); })
              .then(function (b) { blobToSave(b, name); });
  }

  // 1) <a download href="blob:..."> wale downloads
  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download && /^(blob:|data:)/.test(this.href)) {
      saveFromUrl(this.href, this.download);
      return;
    }
    return origClick.apply(this, arguments);
  };

  document.addEventListener('click', function (e) {
    const a = e.target.closest && e.target.closest('a[download]');
    if (a && /^(blob:|data:)/.test(a.href)) {
      e.preventDefault();
      saveFromUrl(a.href, a.download);
    }
  }, true);

  // 2) jsPDF ka pdf.save() automatic patch
  const timer = setInterval(function () {
    if (window.jspdf && window.jspdf.jsPDF) {
      window.jspdf.jsPDF.prototype.save = function (name) {
        const b64 = this.output('datauristring').split(',')[1];
        AndroidSave.saveFile(b64, name || 'document.pdf', 'application/pdf');
      };
      clearInterval(timer);
    }
  }, 300);
  setTimeout(function () { clearInterval(timer); }, 60000);
})();
