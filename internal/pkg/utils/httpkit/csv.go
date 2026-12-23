package httpkit

import (
	"io"
	"net/http"
)

// CSV starts the download only after the first batch is ready. A truncated
// response must not be presented as a successful download or contain JSON.
func CSV(w http.ResponseWriter, r *http.Request, name string, export func(io.Writer) error) {
	stream := &csvStream{ResponseWriter: w, name: name}
	if err := export(stream); err != nil {
		if stream.started {
			panic(http.ErrAbortHandler)
		}
		WriteError(w, r, err)
	}
}

type csvStream struct {
	http.ResponseWriter
	name    string
	started bool
}

func (s *csvStream) Write(p []byte) (int, error) {
	if !s.started {
		s.Header().Set("Content-Disposition", `attachment; filename="`+s.name+`"`)
		s.Header().Set("Content-Type", "text/csv; charset=utf-8")
		s.Header().Set("Cache-Control", "no-store")
		s.started = true
	}
	return s.ResponseWriter.Write(p)
}
