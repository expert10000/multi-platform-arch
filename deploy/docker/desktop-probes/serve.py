import http.server,sys,urllib.request,urllib.parse,urllib.error,os,re
os.chdir(sys.argv[1])
UPSTREAMS={"node":"http://node:3400","spring":"http://spring:3200","python":"http://python:3100","aspnet":"http://aspnet:3300"}
SELECTED=os.environ.get("DZONE_SELECTED_BACKEND","node")
if SELECTED not in UPSTREAMS: raise ValueError("Unsupported selected backend")
class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/api/"): self.proxy("GET")
        else: super().do_GET()
    def do_POST(self): self.proxy("POST")
    def do_PUT(self): self.proxy("PUT")
    def proxy(self,method):
        # Only the synthetic document experiment API; no admin or arbitrary upstreams.
        if self.headers.get("Host") not in ("127.0.0.1:16083","localhost:16083"):
            self.send_error(403); return
        if method!="GET" and self.headers.get("Origin") not in ("http://127.0.0.1:16083","http://localhost:16083"):
            self.send_error(403); return
        for prefix,upstream in [("/api/"+key,url) for key,url in UPSTREAMS.items()]+[("/api/selected",UPSTREAMS[SELECTED])]:
            if self.path.startswith(prefix+"/"):
                route=self.path[len(prefix):]
                path=urllib.parse.urlsplit(route).path
                allowed=(method=="GET" and path in ("/health","/workspaces","/documents","/jobs")) or (method=="POST" and path in ("/workspaces","/documents")) or (method=="PUT" and re.fullmatch(r"/documents/[A-Za-z0-9_-]+",path))
                if not allowed: self.send_error(403); return
                body=None
                if method!="GET":
                    try: size=int(self.headers.get("Content-Length","0"))
                    except ValueError: self.send_error(400); return
                    if not 0<size<=65536 or self.headers.get_content_type()!="application/json":
                        self.send_error(400); return
                    body=self.rfile.read(size)
                try:
                    req=urllib.request.Request(upstream+route,data=body,method=method,headers={"Content-Type":"application/json"})
                    try: result=urllib.request.urlopen(req,timeout=15)
                    except urllib.error.HTTPError as error: result=error
                    with result:
                        payload=result.read()
                        self.send_response(result.status); self.send_header("Content-Type","application/json"); self.send_header("Content-Length",str(len(payload))); self.end_headers(); self.wfile.write(payload)
                except Exception: self.send_error(502)
                return
        self.send_error(403)
http.server.ThreadingHTTPServer(("0.0.0.0",6080),Handler).serve_forever()
