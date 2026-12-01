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

package cmd

import (
	"bufio"
	"context"
	"database/sql"
	"errors"
	"flag"
	"fmt"
	"io"
	"strings"
	"syscall"

	"github.com/burningmantech/ranger-ims-go/conf"
	"github.com/burningmantech/ranger-ims-go/lib/argon2id"
	"github.com/burningmantech/ranger-ims-go/store"
	"github.com/burningmantech/ranger-ims-go/store/imsdb"
	"golang.org/x/term"
)

const addUserLong = "Add or update a user in the IMS-native directory\n\n" +
	"This is for deployments with IMS_DIRECTORY=ims, and it's mainly useful for\n" +
	"bootstrapping: a fresh deployment has no users, and the admin web UI requires\n" +
	"logging in as a user listed in IMS_ADMINS. Use this command to create that\n" +
	"first user, then add their handle to IMS_ADMINS.\n\n" +
	"If a user with the given handle already exists, their password (and email,\n" +
	"if provided) is updated, and the user is marked active.\n\n" +
	"The password is read from an interactive prompt, or from stdin\n" +
	"with --password-stdin."

var addUserCommand = command{
	name:    "add-user",
	summary: "Add or update a user in the IMS-native directory",
	run:     runAddUser,
}

type addUserOptions struct {
	envFilename string
	handle      string
	email       string
	// onsite is nil when --onsite wasn't given, so an existing user's value is kept.
	onsite        *bool
	passwordStdin bool
}

func parseAddUserFlags(args []string, std stdio) (opts addUserOptions, exitCode int, ok bool) {
	fs := newFlagSet("add-user", addUserLong, std)
	envFilename := fs.String(envfileFlagName, envFileDefaultName, envfileFlagUsage)
	handle := fs.String("handle", "", "The user's handle, i.e. the name they use to log in (required)")
	email := fs.String("email", "", "The user's email address (optional; may also be used to log in)")
	onsite := fs.Bool("onsite", false,
		"Mark the user as onsite (relevant only to 'onsite' validity access rules)")
	passwordStdin := fs.Bool("password-stdin", false,
		"Read the password from stdin rather than prompting for it")
	if code, ok := parseFlags(fs, args); !ok {
		return addUserOptions{}, code, false
	}
	if code, ok := requireFlag(fs, "handle"); !ok {
		return addUserOptions{}, code, false
	}

	var onsiteOpt *bool
	fs.Visit(func(f *flag.Flag) {
		if f.Name == "onsite" {
			onsiteOpt = onsite
		}
	})
	return addUserOptions{
		envFilename:   *envFilename,
		handle:        *handle,
		email:         *email,
		onsite:        onsiteOpt,
		passwordStdin: *passwordStdin,
	}, 0, true
}

func runAddUser(ctx context.Context, args []string, std stdio) (exitCode int) {
	opts, code, ok := parseAddUserFlags(args, std)
	if !ok {
		return code
	}
	err := addUser(ctx, opts, std)
	if err != nil {
		_, _ = fmt.Fprintf(std.err, "Error: %v\n", err)
		return 1
	}
	return 0
}

func addUser(ctx context.Context, opts addUserOptions, std stdio) error {
	imsCfg := mustApplyEnvConfig(conf.DefaultIMS(), opts.envFilename)
	err := checkAddUserConfig(imsCfg)
	if err != nil {
		return err
	}

	password, err := readPassword(opts.passwordStdin, std.in)
	if err != nil {
		return fmt.Errorf("[readPassword]: %w", err)
	}
	hashed := argon2id.CreateHash(password, argon2id.SecondRecommendedParams)

	imsDB, err := store.SqlDB(ctx, imsCfg.Store, true)
	if err != nil {
		return fmt.Errorf("[store.SqlDB]: %w", err)
	}
	defer func() { _ = imsDB.Close() }()
	imsDBQ := store.NewDBQ(imsDB, imsdb.New())

	created, err := upsertDirectoryUser(ctx, imsDBQ, opts.handle, opts.email, opts.onsite, hashed)
	if err != nil {
		return err
	}
	// These go to stderr, as cobra's cmd.Printf did.
	if created {
		_, _ = fmt.Fprintf(std.err, "Created user %v\n", opts.handle)
	} else {
		_, _ = fmt.Fprintf(std.err, "Updated existing user %v\n", opts.handle)
	}
	_, _ = fmt.Fprintf(std.err, "To make this user an IMS administrator, add %q to IMS_ADMINS\n", opts.handle)
	return nil
}

func checkAddUserConfig(imsCfg *conf.IMSConfig) error {
	if imsCfg.Directory.Directory != conf.DirectoryTypeIMS {
		return fmt.Errorf("add-user manages the IMS-native directory, but this deployment's "+
			"IMS_DIRECTORY is %q. Set IMS_DIRECTORY=ims to use the IMS-native directory",
			imsCfg.Directory.Directory)
	}
	if imsCfg.Store.Type != conf.DBStoreTypeMaria {
		return fmt.Errorf("add-user requires a MariaDB IMS datastore, but this deployment's "+
			"store type is %q", imsCfg.Store.Type)
	}
	return nil
}

// upsertDirectoryUser creates the user with the given handle, or, if one already
// exists, reactivates them and resets their password. An empty email or a nil
// onsite leaves an existing user's value alone.
func upsertDirectoryUser(
	ctx context.Context, imsDBQ *store.DBQ,
	handle, email string, onsite *bool, hashedPassword string,
) (created bool, err error) {
	existing, err := imsDBQ.DirectoryPersonByHandle(ctx, imsDBQ, handle)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		_, err = imsDBQ.DirectoryCreatePerson(ctx, imsDBQ, imsdb.DirectoryCreatePersonParams{
			Handle:   handle,
			Email:    sql.NullString{String: email, Valid: email != ""},
			Password: hashedPassword,
			Active:   true,
			Onsite:   onsite != nil && *onsite,
		})
		if err != nil {
			return false, fmt.Errorf("[DirectoryCreatePerson]: %w", err)
		}
		return true, nil
	case err != nil:
		return false, fmt.Errorf("[DirectoryPersonByHandle]: %w", err)
	}

	newEmail := existing.Email
	if email != "" {
		newEmail = sql.NullString{String: email, Valid: true}
	}
	newOnsite := existing.Onsite
	if onsite != nil {
		newOnsite = *onsite
	}
	err = imsDBQ.DirectoryUpdatePerson(ctx, imsDBQ, imsdb.DirectoryUpdatePersonParams{
		Handle: existing.Handle,
		Email:  newEmail,
		Active: true,
		Onsite: newOnsite,
		ID:     existing.ID,
	})
	if err != nil {
		return false, fmt.Errorf("[DirectoryUpdatePerson]: %w", err)
	}
	err = imsDBQ.DirectorySetPersonPassword(ctx, imsDBQ, imsdb.DirectorySetPersonPasswordParams{
		Password: hashedPassword,
		ID:       existing.ID,
	})
	if err != nil {
		return false, fmt.Errorf("[DirectorySetPersonPassword]: %w", err)
	}
	return false, nil
}

func readPassword(fromStdin bool, stdin io.Reader) (string, error) {
	if fromStdin {
		password, err := bufio.NewReader(stdin).ReadString('\n')
		if err != nil && password == "" {
			return "", fmt.Errorf("failed to read password from stdin: %w", err)
		}
		password = strings.TrimRight(password, "\r\n")
		if password == "" {
			return "", errors.New("empty password provided on stdin")
		}
		return password, nil
	}
	stderrPrintf("Password: ")
	first, err := term.ReadPassword(syscall.Stdin)
	stderrPrintf("\n")
	if err != nil {
		return "", fmt.Errorf("failed to read password (use --password-stdin if not on a terminal): %w", err)
	}
	stderrPrintf("Confirm password: ")
	second, err := term.ReadPassword(syscall.Stdin)
	stderrPrintf("\n")
	if err != nil {
		return "", fmt.Errorf("failed to read password confirmation: %w", err)
	}
	if string(first) != string(second) {
		return "", errors.New("passwords did not match")
	}
	if len(first) == 0 {
		return "", errors.New("empty password provided")
	}
	return string(first), nil
}
