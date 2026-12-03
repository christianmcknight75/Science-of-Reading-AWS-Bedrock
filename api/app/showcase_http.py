"""HTTPS requests carrying showcase credentials never follow redirects."""

from urllib.request import HTTPRedirectHandler, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # type: ignore[no-untyped-def]
        return None


open_request = build_opener(NoRedirect()).open
