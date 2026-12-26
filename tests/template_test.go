package templatecheck

import (
	"bytes"
	"html"
	"html/template"
	"regexp"
	"strings"
	"testing"
)

// Exercise the email's conditional links using the Go HTML template engine.
func TestRecoveryTemplate(t *testing.T) {
	page := "https://www.blacktidessoftware.com/ghost-atlas/"
	target := page + "reset-password/#type=recovery&token_hash=fixture-hash"
	original := "https://example.invalid/auth/verify?token=example&type=recovery"
	tpl, err := template.ParseFiles("../ops/ghost-atlas/reset-password.html")
	if err != nil {
		t.Fatal(err)
	}
	for destination, want := range map[string]string{
		"ghostatlas://social/callback":         target,
		page + "reset-password/":               target,
		page + "delete-account/":               target,
		"https://example.invalid/other-client": original,
	} {
		var body bytes.Buffer
		err := tpl.Execute(&body, map[string]string{
			"TokenHash": "fixture-hash", "RedirectTo": destination, "ConfirmationURL": original,
		})
		if err != nil {
			t.Fatal(err)
		}
		hasName := strings.Contains(body.String(), "Ghost Atlas</strong> <span") && strings.Contains(body.String(), ">Social</span>")
		hasPin := strings.Contains(body.String(), page+"brand/ghost-pin.png")
		if hasName != (want == target) || hasPin != (want == target) {
			t.Errorf("incorrect Social branding for %s", destination)
		}
		links := regexp.MustCompile(`href="([^"]*)"`).FindAllStringSubmatch(body.String(), -1)
		if len(links) != 1 || html.UnescapeString(links[0][1]) != want || strings.Contains(body.String(), "delete-account") {
			t.Errorf("unexpected recovery email for %s", destination)
		}
	}
}
