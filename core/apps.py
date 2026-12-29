from django.apps import AppConfig


class CoreConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'core'

    def ready(self):
        # rich text is cleaned of scripts and unsafe markup every time it is saved (admin, imports, commands)
        from django.db.models.signals import pre_save
        from . import security
        for label in security.RICH_TEXT:
            pre_save.connect(security.sanitize_instance, sender=label, dispatch_uid=f"sanitize:{label}")
