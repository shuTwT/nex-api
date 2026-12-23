// Package migrations packages the same SQL and checksum used by the offline CLI.
package migrations

import (
	"embed"
	"fmt"

	"ariga.io/atlas/sql/migrate"
)

//go:embed *.sql atlas.sum
var files embed.FS

func Directory(target string) (migrate.Dir, error) {
	entries, err := files.ReadDir(".")
	if err != nil {
		return nil, err
	}
	dir := &migrate.MemDir{}
	for _, entry := range entries {
		data, err := files.ReadFile(entry.Name())
		if err != nil {
			return nil, err
		}
		if err := dir.WriteFile(entry.Name(), data); err != nil {
			return nil, err
		}
	}
	if err := migrate.Validate(dir); err != nil {
		return nil, err
	}
	list, err := dir.Files()
	if err != nil {
		return nil, err
	}
	if len(list) == 0 || list[len(list)-1].Version() != target {
		return nil, fmt.Errorf("embedded migrations do not match Ent baseline %s", target)
	}
	return dir, nil
}
