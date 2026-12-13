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

        var context = SpringApplication.run(SoelApplication.class, args);

        // Exclusivo do launcher Electron: o pipe fecha quando a janela encerra
        // ou o processo pai desaparece. Não interfere no Maven ou nos testes.
        if ("true".equals(System.getenv("SOEL_DESKTOP_STDIN"))) {
            Thread watcher = new Thread(() -> {
                try {
                    while (System.in.read() != -1) { /* aguarda EOF */ }
                } catch (java.io.IOException ignored) {
                    // Pipe fechado: encerra o servidor normalmente.
                }
                context.close();
                System.exit(0);
            }, "soel-desktop-shutdown");
            watcher.setDaemon(true);
            watcher.start();
        }
    }
}
