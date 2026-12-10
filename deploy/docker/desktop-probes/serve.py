import http.server,sys,urllib.request,urllib.parse,os
os.chdir(sys.argv[1])
class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        for prefix,upstream in (("/api/node","http://node:3400"),("/api/spring","http://spring:3200")):
            if self.path.startswith(prefix+"/"):
                route=self.path[len(prefix):]
                path=urllib.parse.urlsplit(route).path
                if path not in ("/health","/workspaces","/documents"):
                    self.send_error(403); return
                try:
                    with urllib.request.urlopen(upstream+route,timeout=15) as result:
                        body=result.read()
                    self.send_response(200); self.send_header("Content-Type","application/json"); self.send_header("Content-Length",str(len(body))); self.end_headers(); self.wfile.write(body)
                except Exception:
                    self.send_error(502)
                return
        super().do_GET()
http.server.ThreadingHTTPServer(("0.0.0.0",6080),Handler).serve_forever()
