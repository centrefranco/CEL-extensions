const query = new URLSearchParams(location.search);
const area = document.querySelector("textarea");
const signature = query.has("legacy") ? "" : 'data-cel-template="handlebars" data-cel-course-code="EAE4C"';
const content = query.has("bank") ? '<main class="content-bank"><section data-shared-content="titre">Cours</section></main>' :
  '<div data-component="trame" class="mceNonEditable" data-prop-source="module2.html">' +
  '<div data-slot="contenu" class="mceEditable"><p>Paragraphe initial</p><p>Paragraphe final</p></div></div>';
area.value = '<!doctype html><html><body ' + signature + '>' + content + '</body></html>';

if (query.has("delay")) await new Promise(done => setTimeout(done, 450));
if (query.has("two")) {
  const second = area.cloneNode(true);
  second.id = "autre";
  second.value = area.value;
  area.after(second);
}
await tinymce.init({
  selector: "textarea", license_key: "gpl", height: 490, menubar: false,
  plugins: "fullscreen table", toolbar: "undo redo | bold italic | table fullscreen",
  editable_class: "mceEditable", noneditable_class: "mceNonEditable",
  content_style: `
    body {font:1rem/1.5 system-ui}
    [data-component-type] {border:.125rem dashed currentColor; padding:.5rem; margin:1rem 0}
    [data-slot] {min-height:1rem} img {max-width:10rem}
  `,
  init_instance_callback(editor) {
    if (query.has("body")) editor.getBody().dataset.celTemplate = "handlebars";
  }
});
