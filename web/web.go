// Package web 提供内嵌前端静态资产。
package web

import (
	"embed"
	"io/fs"
	"net/http"
	"os"
	"strings"
)

// FS 编译嵌入的静态网页资源文件系统。
//
//go:embed dist vendor
var FS embed.FS

// Handler serves the built React UI and the offline runtimes from the same executable.
func Handler() http.Handler {
	rootFS := fs.FS(FS)
	if info, err := os.Stat("web/dist/index.html"); err == nil && !info.IsDir() {
		if vinfo, verr := os.Stat("web/vendor"); verr == nil && vinfo.IsDir() {
			rootFS = os.DirFS("web")
		}
	}
	dist, err := fs.Sub(rootFS, "dist")
	if err != nil {
		panic("embedded web distribution missing: " + err.Error())
	}
	app := http.FileServer(http.FS(dist))
	assets := http.FileServer(http.FS(rootFS))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		// The entry point must revalidate after an embedded UI update, otherwise
		// an old tab can reference chunks absent from the new executable.
		w.Header().Set("Cache-Control", "no-cache")
		if strings.HasPrefix(r.URL.Path, "/vendor/") {
			w.Header().Set("Access-Control-Allow-Origin", "*")
			w.Header().Set("Referrer-Policy", "no-referrer")
			if strings.HasPrefix(r.URL.Path, "/vendor/fonts/") && strings.HasSuffix(r.URL.Path, ".woff2") {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			}
			assets.ServeHTTP(w, r)
			return
		}
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Access-Control-Allow-Origin", "*")
			if info, err := fs.Stat(dist, strings.TrimPrefix(r.URL.Path, "/")); err == nil && !info.IsDir() {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			} else {
				w.Header().Set("Cache-Control", "no-store")
				// FileServer's error response may strip cache headers. Keep the
				// missing-chunk response explicitly uncacheable across upgrades.
				w.WriteHeader(http.StatusNotFound)
				return
			}
		}
		if strings.HasPrefix(r.URL.Path, "/players/") && strings.HasSuffix(r.URL.Path, ".html") {
			w.Header().Set("Content-Security-Policy", "sandbox allow-scripts allow-pointer-lock allow-modals allow-downloads; frame-ancestors 'self'")
			w.Header().Set("Referrer-Policy", "no-referrer")
		}
		app.ServeHTTP(w, r)
	})
}
