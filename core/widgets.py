from django import forms


class RichTextWidget(forms.Textarea):
    """محرر نصوص بسيط (Quill) يحفظ HTML في حقل نصي عادي."""

    template_name = "admin/widgets/richtext.html"

    class Media:
        css = {"all": ("vendor/quill/quill.snow.css", "css/admin-richtext.css")}
        js = ("vendor/quill/quill.js", "js/admin-richtext.js")
