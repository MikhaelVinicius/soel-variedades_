
package br.com.soel.catalog;

import br.com.soel.core.Store;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.*;
import org.apache.commons.csv.*;
import org.apache.poi.ss.usermodel.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.transaction.annotation.Transactional;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.math.*;
import java.util.*;

import static br.com.soel.core.Store.*;

@RestController
@RequestMapping("/api/admin/import")
public class ImportController {

    final Store s;
    final CatalogService c;

    public ImportController(Store s, CatalogService c) {
        this.s = s;
        this.c = c;
    }

    long cents(String value) {
        return new BigDecimal(value.strip().replace(',', '.'))
            .movePointRight(2)
            .setScale(0, RoundingMode.HALF_UP)
            .longValueExact();
    }

    @PostMapping("/preview")
    public Object preview(
        @RequestParam("file") MultipartFile file
    ) throws Exception {

        var lines = new ArrayList<List<String>>();

        String name = Objects.requireNonNull(
            file.getOriginalFilename()
        ).toLowerCase(Locale.ROOT);

        if (name.endsWith(".xlsx")) {

            try (var book = WorkbookFactory.create(file.getInputStream())) {

                var fmt = new DataFormatter(Locale.US);

                for (Row row : book.getSheetAt(0)) {

                    var values = new ArrayList<String>();

                    for (int i = 0; i < 6; i++) {
                        values.add(fmt.formatCellValue(row.getCell(i)));
                    }

                    lines.add(values);

                    check(
                        lines.size() <= 2001,
                        "Limite de 2000 produtos por arquivo"
                    );
                }
            }

        } else if (name.endsWith(".csv")) {

            try (
                var reader = new InputStreamReader(
                    file.getInputStream(),
                    StandardCharsets.UTF_8
                );
                var parser = CSVFormat.DEFAULT.builder()
                    .setDelimiter(';')
                    .get()
                    .parse(reader)
            ) {

                for (var row : parser) {

                    var values = new ArrayList<String>();

                    row.forEach(values::add);

                    lines.add(values);

                    check(
                        lines.size() <= 2001,
                        "Limite de 2000 produtos por arquivo"
                    );
                }
            }

        } else {
            throw bad("Use XLSX ou CSV separado por ponto e vírgula");
        }

        check(
            !lines.isEmpty() && lines.getFirst().size() >= 6,
            "Cabeçalho inválido"
        );

        check(
            lines.getFirst().getFirst()
                .replace("\uFEFF", "")
                .equalsIgnoreCase("nome"),
            "Use o modelo indicado"
        );

        ArrayNode rows = s.json.createArrayNode();

        List<String> errors = new ArrayList<>();
        Set<String> refs = new HashSet<>();

        for (int k = 1; k < lines.size(); k++) {

            var row = lines.get(k);

            if (row.stream().allMatch(String::isBlank)) {
                continue;
            }

            try {

                ObjectNode b = rows.objectNode();

                b.put("name", row.get(0).strip());

                String ref = row.get(1).strip();

                if (!ref.isEmpty()) {

                    check(
                        refs.add(ref),
                        "Referência repetida"
                    );

                    check(
                        s.scalar(
                            "SELECT count(*) FROM products WHERE reference=?",
                            ref
                        ) == 0,
                        "Referência já cadastrada"
                    );

                    b.put("reference", ref);
                }

                b.put("price", cents(row.get(2)));

                if (!row.get(3).isBlank()) {
                    b.put("cost", cents(row.get(3)));
                }

                b.put(
                    "stock",
                    row.get(4).isBlank()
                        ? 0
                        : Long.parseLong(row.get(4).strip())
                );

                if (!row.get(5).isBlank()) {
                    b.put(
                        "minimum",
                        Long.parseLong(row.get(5).strip())
                    );
                }

                text(b, "name");
                positive(b, "price");
                optional(b, "cost");
                nonnegative(b, "stock");
                optional(b, "minimum");

                rows.add(b);

            } catch (Exception e) {

                errors.add(
                    "Linha " + (k + 1) + ": revise dados ou referência"
                );
            }
        }

        return Map.of(
            "rows", rows,
            "errors", errors
        );
    }

    @PostMapping("/confirm")
    @Transactional
    public Object confirm(@RequestBody JsonNode rows) {

        check(
            rows.isArray() && rows.size() <= 2000,
            "Arquivo inválido"
        );

        for (var row : rows) {
            c.save(null, row);
        }

        s.audit("IMPORT", rows.size() + " produtos");

        return Map.of("count", rows.size());
    }
}
