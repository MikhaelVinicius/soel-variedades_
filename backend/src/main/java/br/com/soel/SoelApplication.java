
package br.com.soel;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class SoelApplication {

    public static void main(String[] args) {

        if (args.length == 4 && args[0].equals("restore")) {
            try {
                br.com.soel.backup.BackupCrypto.restore(
                    java.nio.file.Path.of(args[1]),
                    java.nio.file.Path.of(args[2]),
                    java.nio.file.Path.of(args[3])
                );
            } catch (Exception e) {
                throw new IllegalStateException("Restauração falhou", e);
            }

            return;
        }

        SpringApplication.run(SoelApplication.class, args);
    }
}
