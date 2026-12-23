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

// Command dev runs the IMS server on the host with live reloading, against the
// seeded databases in docker-compose.dev.yml. Run it from the repo root.
package main

import (
	"cmp"
	"errors"
	"fmt"
	"log"
	"net"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"syscall"
	"time"

	"github.com/burningmantech/ranger-ims-go/lib/dotenv"
)

const envFile = ".env.dev"

func main() {
	err := run()
	if err != nil {
		log.Fatal(err)
	}
}

func run() error {
	err := dotenv.Load(envFile)
	if err != nil {
		return fmt.Errorf("[dotenv.Load] (`make compose/live` creates this file): %w", err)
	}
	err = configureEnv()
	if err != nil {
		return fmt.Errorf("[configureEnv]: %w", err)
	}
	err = preferRootlessDocker()
	if err != nil {
		return fmt.Errorf("[preferRootlessDocker]: %w", err)
	}

	// Outlive the first signal, so that the databases get stopped.
	signals := make(chan os.Signal, 1)
	signal.Notify(signals, os.Interrupt, syscall.SIGTERM)

	defer func() {
		stopErr := compose("stop").Run()
		if stopErr != nil {
			log.Printf("Failed to stop the databases: %v", stopErr)
		}
	}()
	err = compose("up", "--detach", "--wait").Run()
	if err != nil {
		return fmt.Errorf("[compose up] (see the notes in docker-compose.dev.yml): %w", err)
	}

	// Without an explicit envfile, the server would also read ./.env.
	air := command("go", "tool", "-modfile=tools/go.mod", "air",
		"--build.args_bin", "serve,--print-config=false,--envfile="+envFile)
	err = air.Start()
	if err != nil {
		return fmt.Errorf("[air.Start]: %w", err)
	}
	done := make(chan error, 1)
	go func() { done <- air.Wait() }()

	select {
	case err = <-done:
		if err != nil {
			return fmt.Errorf("[air]: %w", err)
		}
		return nil
	case sig := <-signals:
		// Ctrl+C reaches the whole process group, but a SIGTERM may be only for us.
		if sig == syscall.SIGTERM {
			err = air.Process.Signal(sig)
			if err != nil && !errors.Is(err, os.ErrProcessDone) {
				log.Printf("Failed to signal air: %v", err)
			}
		}
		// Air was told to stop, so its exit status is of no interest.
		_ = <-done
		return nil
	}
}

// configureEnv sets the variables shared by the server and docker-compose.dev.yml,
// both of which inherit this process's environment.
func configureEnv() error {
	env := map[string]string{
		"IMS_HOSTNAME":               "127.0.0.1",
		"IMS_PORT":                   envOr("IMS_HOST_PORT", "8080"),
		"IMS_EVENT_DELETION_ENABLED": "true",
		// Browsers reach this server at http://localhost, where WebKit drops Secure cookies.
		"IMS_INSECURE_COOKIES": "true",

		"IMS_DEV_DB_PORT":  envOr("IMS_DEV_DB_PORT", "13306"),
		"IMS_DB_HOST_NAME": "127.0.0.1",
		"IMS_DB_HOST_PORT": envOr("IMS_DEV_DB_PORT", "13306"),
		"IMS_DB_DATABASE":  envOr("IMS_DB_DATABASE", "ims"),
		"IMS_DB_USER_NAME": envOr("IMS_DB_USER_NAME", "ims"),
		"IMS_DB_PASSWORD":  envOr("IMS_DB_PASSWORD", "ims"),

		"IMS_DEV_DMS_PORT":  envOr("IMS_DEV_DMS_PORT", "13307"),
		"IMS_DMS_HOST_NAME": "127.0.0.1",
		"IMS_DMS_HOST_PORT": envOr("IMS_DEV_DMS_PORT", "13307"),
		"IMS_DMS_DATABASE":  envOr("IMS_DMS_DATABASE", "rangers"),
		"IMS_DMS_USERNAME":  envOr("IMS_DMS_USERNAME", "clubhouseuser"),
		"IMS_DMS_PASSWORD":  envOr("IMS_DMS_PASSWORD", "clubhousepassword"),
	}
	for k, v := range env {
		err := os.Setenv(k, v)
		if err != nil {
			return fmt.Errorf("[Setenv] %v: %w", k, err)
		}
	}
	return nil
}

// preferRootlessDocker points the docker CLI at the user's rootless Docker daemon,
// if one is running, unless the environment already picks a daemon.
func preferRootlessDocker() error {
	runtimeDir := os.Getenv("XDG_RUNTIME_DIR")
	if runtime.GOOS != "linux" || runtimeDir == "" ||
		os.Getenv("DOCKER_HOST") != "" || os.Getenv("DOCKER_CONTEXT") != "" {
		return nil
	}
	// Dial it, since a daemon that crashed leaves its socket file behind.
	socket := filepath.Join(runtimeDir, "docker.sock")
	// #nosec G704: it's the developer's own environment
	conn, err := net.DialTimeout("unix", socket, time.Second)
	if err != nil {
		// No rootless daemon, so leave the choice to the docker CLI.
		return nil //nolint:nilerr
	}
	_ = conn.Close()
	// #nosec G706: as above
	log.Printf("Using the rootless Docker daemon at %v", socket)
	err = os.Setenv("DOCKER_HOST", "unix://"+socket)
	if err != nil {
		return fmt.Errorf("[Setenv]: %w", err)
	}
	return nil
}

func envOr(key, fallback string) string {
	return cmp.Or(os.Getenv(key), fallback)
}

func compose(args ...string) *exec.Cmd {
	return command("docker", append([]string{
		"compose", "--env-file", envFile, "-f", "docker-compose.dev.yml",
	}, args...)...)
}

func command(name string, args ...string) *exec.Cmd {
	// #nosec G204: we control the command here
	cmd := exec.Command(name, args...)
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	return cmd
}
