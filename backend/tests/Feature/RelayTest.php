<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Process;
use Tests\TestCase;

/** The relay of the online modes (Laravel Reverb), started as the pod's entrypoint does. */
class RelayTest extends TestCase
{
    /** (it looks for a word to restart at its start and then every five seconds: what fails here would end a running one) */
    public function test_it_needs_no_database(): void
    {
        $free = stream_socket_server('tcp://127.0.0.1:0');
        $port = substr(strrchr(stream_socket_get_name($free, false), ':'), 1);
        fclose($free);

        $relay = Process::path(base_path())
            ->env(['CACHE_STORE' => 'database', 'DB_CONNECTION' => 'sqlite', 'DB_DATABASE' => '/there/is/none.sqlite', 'LOG_CHANNEL' => 'stderr'])
            ->start([PHP_BINARY, 'artisan', 'reverb:start', '--host=127.0.0.1', "--port={$port}"]);
        try {
            for ($end = microtime(true) + 20; $relay->running() && $relay->output().$relay->errorOutput() === '' && microtime(true) < $end;) {
                usleep(20_000);
            }
            $this->assertStringContainsString("Starting server on 127.0.0.1:{$port}", $relay->output(), $relay->errorOutput());
        } finally {
            $relay->signal(SIGKILL);
        }
    }
}
