
package br.com.soel.config;

import com.zaxxer.hikari.HikariDataSource;
import java.nio.file.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import javax.sql.DataSource;

@Configuration
public class DatabaseConfig {

    @Bean(destroyMethod = "close")
    DataSource dataSource(@Value("${soel.home}") String home) throws Exception {

        Files.createDirectories(Path.of(home));

        HikariDataSource ds = new HikariDataSource();

        ds.setJdbcUrl(
            "jdbc:sqlite:" + Path.of(home, "soel.db").toAbsolutePath()
        );

        ds.setMaximumPoolSize(1);
        ds.setConnectionInitSql("PRAGMA foreign_keys=ON");
        ds.setConnectionTimeout(30000);

        try (var c = ds.getConnection(); var s = c.createStatement()) {
            s.execute("PRAGMA journal_mode=WAL");
            s.execute("PRAGMA busy_timeout=5000");
            s.execute("PRAGMA synchronous=FULL");
        }

        new ResourceDatabasePopulator(
            new ClassPathResource("schema.sql")
        ).execute(ds);

        return ds;
    }
}
