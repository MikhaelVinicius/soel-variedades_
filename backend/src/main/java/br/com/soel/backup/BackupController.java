
package br.com.soel.backup;

import org.springframework.web.bind.annotation.*;
import java.util.Map;

@RestController
@RequestMapping("/api/admin/backup")
public class BackupController {

    final BackupService b;

    public BackupController(BackupService b) {
        this.b = b;
    }

    @GetMapping
    public Object status() throws Exception {
        return b.status();
    }

    @PostMapping
    public Object run() throws Exception {
        return Map.of("name", b.snapshot());
    }
}
