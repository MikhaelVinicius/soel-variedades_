
package br.com.soel.backup;

import br.com.soel.core.Store;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.auth.credentials.*;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.core.client.config.ClientOverrideConfiguration;
import java.nio.file.*;
import java.net.URI;
import java.time.*;
import java.util.*;

@Service
public class BackupService {

    final Store s;

    final Path home, dir;

    volatile String local = "Ainda não executado";
    volatile String remote = "Não configurado";
    volatile String clock = "Não verificado";

    volatile String lastLocal = "";
    volatile String lastRemote = "";

    volatile long lastAudit = -1;

    public BackupService(
        Store s,
        @Value("${soel.home}") String home
    ) throws Exception {

        this.s = s;

        this.home = Path.of(home);

        dir = this.home.resolve("backups");

        Files.createDirectories(dir);
    }

    @Scheduled(fixedDelay = 900000, initialDelay = 60000)
    public void scheduled() {

        try {

            if (
                s.scalar(
                    "SELECT coalesce(max(id),0) FROM audit"
                ) != lastAudit
            ) {
                snapshot();
            }

        } catch (Exception e) {

            local = "Falha no backup local: "
                + e.getClass().getSimpleName();
        }
    }

    public synchronized String snapshot() throws Exception {

        if (
            Files.getFileStore(home).getUsableSpace()
                < 100L * 1024 * 1024
        ) {
            throw new java.io.IOException("Disco quase cheio");
        }

        long before = s.scalar(
            "SELECT coalesce(max(id),0) FROM audit"
        );

        String name = Instant.now()
            .toString()
            .replace(':', '-')
            + "-"
            + UUID.randomUUID();

        Path plain = dir.resolve(name + ".tmp.db");
        Path partial = dir.resolve(name + ".partial");
        Path dest = dir.resolve(name + ".soel");

        try {

            s.db.execute(
                "VACUUM INTO '"
                + plain.toAbsolutePath()
                    .toString()
                    .replace("'", "''")
                + "'"
            );

            BackupCrypto.verify(plain);

            BackupCrypto.encrypt(
                plain,
                partial,
                BackupCrypto.key(home)
            );

            Files.move(
                partial,
                dest,
                StandardCopyOption.ATOMIC_MOVE
            );

            lastAudit = before;
            lastLocal = s.now();
            local = "OK";

            return dest.getFileName().toString();

        } finally {

            Files.deleteIfExists(plain);

            Files.deleteIfExists(partial);
        }
    }

    String env(String k) {
        return System.getenv(k);
    }

    boolean configured() {

        return List.of(
            "SOEL_R2_ENDPOINT",
            "SOEL_R2_BUCKET",
            "SOEL_R2_ACCESS",
            "SOEL_R2_SECRET"
        ).stream().allMatch(
            k -> env(k) != null && !env(k).isBlank()
        );
    }

    @Scheduled(fixedDelay = 120000, initialDelay = 90000)
    public void upload() {

        if (!configured()) {

            remote = "R2 não configurado";

            return;
        }

        try (
            var client = S3Client.builder()
                .region(Region.of("auto"))
                .endpointOverride(
                    URI.create(env("SOEL_R2_ENDPOINT"))
                )
                .credentialsProvider(
                    StaticCredentialsProvider.create(
                        AwsBasicCredentials.create(
                            env("SOEL_R2_ACCESS"),
                            env("SOEL_R2_SECRET")
                        )
                    )
                )
                .forcePathStyle(true)
                .overrideConfiguration(
                    ClientOverrideConfiguration.builder()
                        .apiCallTimeout(Duration.ofSeconds(40))
                        .apiCallAttemptTimeout(Duration.ofSeconds(20))
                        .build()
                )
                .build();

            var stream = Files.list(dir)
        ) {

            for (Path file : stream
                .filter(p -> p.toString().endsWith(".soel"))
                .sorted()
                .toList()
            ) {

                Path marker = Path.of(file + ".sent");

                if (Files.exists(marker)) {
                    continue;
                }

                client.putObject(
                    r -> r.bucket(env("SOEL_R2_BUCKET"))
                        .key("soel/" + file.getFileName()),
                    RequestBody.fromFile(file)
                );

                Files.writeString(marker, s.now());

                lastRemote = s.now();
            }

            remote = "OK";

        } catch (Exception e) {

            remote = "Pendente: conexão ou credenciais";
        }
    }

    @Scheduled(fixedDelay = 600000, initialDelay = 10000)
    public void checkClock() {

        try {

            var request = java.net.http.HttpRequest
                .newBuilder(
                    URI.create(
                        "https://www.cloudflare.com/?soel_clock="
                        + System.nanoTime()
                    )
                )
                .header("Cache-Control", "no-cache")
                .method(
                    "HEAD",
                    java.net.http.HttpRequest.BodyPublishers.noBody()
                )
                .timeout(Duration.ofSeconds(5))
                .build();

            var response = java.net.http.HttpClient
                .newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build()
                .send(
                    request,
                    java.net.http.HttpResponse.BodyHandlers.discarding()
                );

            var external = ZonedDateTime.parse(
                response.headers()
                    .firstValue("date")
                    .orElseThrow(),
                java.time.format.DateTimeFormatter.RFC_1123_DATE_TIME
            ).toInstant();

            if (
                response.statusCode() >= 400 ||
                response.headers()
                    .firstValue("age")
                    .map(Long::parseLong)
                    .orElse(0L) > 5
            ) {
                throw new java.io.IOException("Fonte inválida");
            }

            long seconds = Duration.between(
                external,
                Instant.now()
            ).abs().toSeconds();

            s.verifyClock(external);

            if (
                seconds > 120 &&
                !clock.startsWith("Horário divergente")
            ) {

                s.audit(
                    "CLOCK_WARNING",
                    "Relógio local divergente da fonte HTTPS"
                );
            }

            clock = seconds > 120
                ? "Horário divergente: ajuste o Windows"
                : "Horário conferido";

        } catch (Exception e) {

            clock =
                "Fonte indisponível; última referência recente ou horário local";
        }
    }

    public Map<String, Object> status() throws Exception {

        try (var files = Files.list(dir)) {

            return Map.of(
                "local", local,
                "remote", remote,
                "clock", clock,
                "lastLocal", lastLocal,
                "lastRemote", lastRemote,
                "files", files
                    .filter(p -> p.toString().endsWith(".soel"))
                    .map(p -> Map.of(
                        "name", p.getFileName().toString(),
                        "sent", Files.exists(Path.of(p + ".sent"))
                    ))
                    .toList()
            );
        }
    }
}
