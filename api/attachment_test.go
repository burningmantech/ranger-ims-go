//
// See the file COPYRIGHT for copyright information.
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.
//

package api

import (
	"github.com/burningmantech/ranger-ims-go/conf"
	"github.com/burningmantech/ranger-ims-go/lib/attachment"
	"github.com/burningmantech/ranger-ims-go/lib/attachment/fake"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"testing"
)

func TestSaveAndRetrieveS3File(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	config := conf.AttachmentsStore{
		Type: "s3",
		S3:   conf.S3Attachments{},
	}
	filename := "myfile.txt"
	fileContents := []byte("hello world")

	// put the fake S3 client in place
	client, err := attachment.NewS3Client(ctx)
	require.NoError(t, err)
	client.S3Funcs = fake.NewS3Funcs()

	// make a test file, then upload it to the fake S3
	tempFilePath := filepath.Join(t.TempDir(), filename)
	err = os.WriteFile(tempFilePath, fileContents, 0600)
	require.NoError(t, err)
	file, err := os.Open(tempFilePath) // #nosec G304
	require.NoError(t, err)
	errHTTP := saveFile(ctx,
		config,
		client,
		filename,
		file,
	)
	require.Nil(t, errHTTP)

	// now retrieve the file from the fake S3
	fileResp, httpError := retrieveFile(ctx, config, client, filename)
	assert.Nil(t, httpError)
	all, err := io.ReadAll(fileResp)
	require.NoError(t, err)
	assert.Equal(t, fileContents, all)
	require.NoError(t, fileResp.Close())
}

func TestSaveAndRetrieveLocalFile(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	tempRoot, err := os.OpenRoot(t.TempDir())
	require.NoError(t, err)
	config := conf.AttachmentsStore{
		Type:  "local",
		Local: conf.LocalAttachments{Dir: tempRoot},
	}
	filename := "myfile.txt"
	fileContents := []byte("hello world")

	// make a test file, then save it via the attachments code
	tempFilePath := filepath.Join(t.TempDir(), filename)
	err = os.WriteFile(tempFilePath, fileContents, 0600)
	require.NoError(t, err)
	file, err := os.Open(tempFilePath) // #nosec G304
	require.NoError(t, err)
	errHTTP := saveFile(ctx,
		config,
		nil,
		filename,
		file,
	)
	require.Nil(t, errHTTP)

	// now retrieve the file from the fake S3
	fileResp, httpError := retrieveFile(ctx, config, nil, filename)
	assert.Nil(t, httpError)
	all, err := io.ReadAll(fileResp)
	require.NoError(t, err)
	assert.Equal(t, fileContents, all)
	require.NoError(t, fileResp.Close())
}

func TestSaveAndRetrieveLocalFile_Errors(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	tempRoot, err := os.OpenRoot(t.TempDir())
	require.NoError(t, err)
	config := conf.AttachmentsStore{
		Type:  "local",
		Local: conf.LocalAttachments{Dir: tempRoot},
	}

	// Try to retrieve a file that doesn't exist
	_, httpError := retrieveFile(ctx, config, nil, "this-file-doesnt-exist")
	require.Error(t, httpError)
	assert.Equal(t, http.StatusNotFound, httpError.Code)

	// Request with empty filename
	_, httpError = retrieveFile(ctx, config, nil, "")
	require.Error(t, httpError)
	assert.Equal(t, http.StatusNotFound, httpError.Code)

	// Try to retrieve a file from outside the local attachments root.
	// i.e. this call to TempDir() creates another temp directory, separate from the one
	// at the top of this test. os.Root won't let us escape from the preconfigured Root.
	_, httpError = retrieveFile(ctx, config, nil, t.TempDir())
	require.Error(t, httpError)
	assert.Equal(t, http.StatusInternalServerError, httpError.Code)
}

func TestSafeToPreviewContentType(t *testing.T) {
	t.Parallel()

	// Known-safe media types pass through unaltered, with any params retained
	assert.Equal(t, "application/pdf", safeToPreviewContentType("application/pdf"))
	assert.Equal(t, "image/png", safeToPreviewContentType("image/png"))
	assert.Equal(t, "video/mp4", safeToPreviewContentType("video/mp4"))
	assert.Equal(t, "text/plain; charset=utf-8", safeToPreviewContentType("text/plain; charset=utf-8"))

	// QuickTime is relabeled as video/mp4 so that Chromium browsers will play it
	assert.Equal(t, "video/mp4", safeToPreviewContentType("video/quicktime"))

	// Other text types are downgraded to text/plain (with params retained),
	// so that browsers won't render them
	assert.Equal(t, "text/plain", safeToPreviewContentType("text/html"))
	assert.Equal(t, "text/plain; charset=utf-8", safeToPreviewContentType("text/html; charset=utf-8"))

	// Scriptable and unknown media types become application/octet-stream
	assert.Equal(t, octetStream, safeToPreviewContentType("image/svg+xml"))
	assert.Equal(t, octetStream, safeToPreviewContentType("application/javascript"))
	assert.Equal(t, octetStream, safeToPreviewContentType("application/json"))

	// Unparseable content types become application/octet-stream too
	assert.Equal(t, octetStream, safeToPreviewContentType(""))
	assert.Equal(t, octetStream, safeToPreviewContentType("not a media type"))
}

func TestPreviewableContentType(t *testing.T) {
	t.Parallel()

	assert.True(t, previewableContentType("image/png"))
	assert.True(t, previewableContentType("video/quicktime"))
	// text types are previewable, because they get downgraded to text/plain
	assert.True(t, previewableContentType("text/html"))

	assert.False(t, previewableContentType("image/svg+xml"))
	assert.False(t, previewableContentType("application/octet-stream"))
	assert.False(t, previewableContentType(""))
}

func TestServedMediaType(t *testing.T) {
	t.Parallel()

	assert.Equal(t, "image/png", servedMediaType("image/png"))
	// params are dropped
	assert.Equal(t, "text/plain", servedMediaType("text/plain; charset=utf-8"))
	// the served type, not the stored one
	assert.Equal(t, "text/plain", servedMediaType("text/html; charset=utf-8"))
	assert.Equal(t, "video/mp4", servedMediaType("video/quicktime"))
	assert.Equal(t, octetStream, servedMediaType("image/svg+xml"))
	assert.Equal(t, octetStream, servedMediaType(""))
}
