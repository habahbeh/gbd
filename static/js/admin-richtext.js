/* محرر النصوص في لوحة الإدارة — Quill rich text editor for admin textareas */
document.addEventListener('DOMContentLoaded', function () {
  document.querySelectorAll('.gbd-richtext').forEach(function (box) {
    var ta = document.getElementById(box.dataset.target);
    var el = box.querySelector('.gbd-richtext-editor');
    if (!ta || !el || typeof Quill === 'undefined') { if (ta) ta.style.display = ''; return; }
    var isEn = /_en$/.test(ta.name);
    var q = new Quill(el, {
      theme: 'snow',
      modules: { toolbar: [
        [{ header: [2, 3, 4, false] }], ['bold', 'italic', 'underline'],
        [{ list: 'ordered' }, { list: 'bullet' }], [{ align: [] }, { direction: 'rtl' }],
        ['link', 'image', 'blockquote'], ['clean']
      ] }
    });
    q.root.setAttribute('dir', isEn ? 'ltr' : 'rtl');
    q.clipboard.dangerouslyPasteHTML(ta.value || '');
    q.on('text-change', function () { ta.value = q.root.innerHTML === '<p><br></p>' ? '' : q.root.innerHTML; });
  });
});
