
package br.com.soel.backup;

import javax.crypto.*;
import javax.crypto.spec.*;
import java.nio.file.*;
import java.security.SecureRandom;
import java.io.*;
import java.util.*;

public final class BackupCrypto {

    private static final byte[] MAGIC = {
        'S', 'O', 'E', 'L', 1
    };

    private BackupCrypto() {
    }

    public static byte[] key(Path home) throws Exception {

        Path file = home.resolve("backup.key");

        if (!Files.exists(file)) {

            byte[] k = new byte[32];

            new SecureRandom().nextBytes(k);

            Files.writeString(
                file,
                Base64.getEncoder().encodeToString(k),
                StandardOpenOption.CREATE_NEW
            );
        }

        byte[] k = Base64.getDecoder().decode(
            Files.readString(file).strip()
        );

        if (k.length != 32) {
            throw new IOException("Chave inválida");
        }

        return k;
    }

    public static void encrypt(
        Path source,
        Path dest,
        byte[] key
    ) throws Exception {

        byte[] nonce = new byte[12];

        new SecureRandom().nextBytes(nonce);

        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");

        c.init(
            Cipher.ENCRYPT_MODE,
            new SecretKeySpec(key, "AES"),
            new GCMParameterSpec(128, nonce)
        );

        c.updateAAD(MAGIC);

        try (
            var out = Files.newOutputStream(
                dest,
                StandardOpenOption.CREATE_NEW
            )
        ) {

            out.write(MAGIC);
            out.write(nonce);

            try (
                var enc = new CipherOutputStream(out, c);
                var in = Files.newInputStream(source)
            ) {
                in.transferTo(enc);
            }
        }
    }

    public static void decrypt(
        Path source,
        Path dest,
        byte[] key
    ) throws Exception {

        try (var in = Files.newInputStream(source)) {

            if (!Arrays.equals(in.readNBytes(5), MAGIC)) {
                throw new IOException("Formato inválido");
            }

            byte[] nonce = in.readNBytes(12);

            if (nonce.length != 12) {
                throw new IOException("Arquivo truncado");
            }

            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");

            c.init(
                Cipher.DECRYPT_MODE,
                new SecretKeySpec(key, "AES"),
                new GCMParameterSpec(128, nonce)
            );

            c.updateAAD(MAGIC);

            try (
                var dec = new CipherInputStream(in, c);
                var out = Files.newOutputStream(
                    dest,
                    StandardOpenOption.CREATE_NEW
                )
            ) {
                dec.transferTo(out);
            }
        }
    }

    public static void verify(Path file) throws Exception {

        try (
            var c = java.sql.DriverManager.getConnection(
                "jdbc:sqlite:" + file.toAbsolutePath()
            );
            var st = c.createStatement();
            var rs = st.executeQuery("PRAGMA integrity_check")
        ) {

            if (!rs.next() || !"ok".equals(rs.getString(1))) {
                throw new IOException("Banco corrompido");
            }
        }

        try (
            var c = java.sql.DriverManager.getConnection(
                "jdbc:sqlite:" + file.toAbsolutePath()
            );
            var st = c.createStatement();
            var rs = st.executeQuery(
                "SELECT version FROM schema_version"
            )
        ) {

            if (!rs.next() || rs.getInt(1) != 1) {
                throw new IOException("Versão incompatível");
            }
        }
    }

    public static void restore(
        Path home,
        Path backup,
        Path keyFile
    ) throws Exception {

        Files.createDirectories(home);

        Path tmp = home.resolve(
            "restore-" + UUID.randomUUID() + ".db"
        );

        Path target = home.resolve("soel.db");

        byte[] key = Base64.getDecoder().decode(
            Files.readString(keyFile).strip()
        );

        // Execute only with Electron and Java stopped.
        // Keep the old DB and its sidecars.

        try {

            decrypt(backup, tmp, key);

            verify(tmp);

            Path old = home.resolve(
                "before-restore-" + UUID.randomUUID()
            );

            Files.createDirectories(old);

            for (String name : List.of(
                "soel.db",
                "soel.db-wal",
                "soel.db-shm",
                "backup.key"
            )) {

                Path p = home.resolve(name);

                if (Files.exists(p)) {
                    Files.copy(p, old.resolve(name));
                }
            }

            Files.deleteIfExists(home.resolve("soel.db-wal"));

            Files.deleteIfExists(home.resolve("soel.db-shm"));

            Files.move(
                tmp,
                target,
                StandardCopyOption.REPLACE_EXISTING,
                StandardCopyOption.ATOMIC_MOVE
            );

            Files.writeString(
                home.resolve("backup.key"),
                Base64.getEncoder().encodeToString(key)
            );

        } finally {

            Files.deleteIfExists(tmp);
        }
    }
}
