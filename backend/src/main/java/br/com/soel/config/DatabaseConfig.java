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
    @Bean(destroyMethod="close")
    DataSource dataSource(@Value("${soel.home}") String home) throws Exception {
        Files.createDirectories(Path.of(home));
        HikariDataSource ds = new HikariDataSource();
        ds.setJdbcUrl("jdbc:sqlite:" + Path.of(home,"soel.db").toAbsolutePath());
        ds.setMaximumPoolSize(1);
        ds.setConnectionInitSql("PRAGMA foreign_keys=ON");
        ds.setConnectionTimeout(30000);
        try (var c=ds.getConnection(); var s=c.createStatement()) {
            s.execute("PRAGMA journal_mode=WAL");
            s.execute("PRAGMA busy_timeout=5000");
            s.execute("PRAGMA synchronous=FULL");

        }
        new ResourceDatabasePopulator(new ClassPathResource("schema.sql")).execute(ds);
        try (var c = ds.getConnection()) {
            c.setAutoCommit(false);
            try {
                int version;
                try (var st = c.createStatement(); var rs = st.executeQuery("SELECT version FROM schema_version")) {
                    if (!rs.next()) throw new IllegalStateException("Banco sem versão");
                    version = rs.getInt(1);
                    if (rs.next()) throw new IllegalStateException("Versões de banco inconsistentes");
                }
                if (version == 1) {
                    org.springframework.jdbc.datasource.init.ScriptUtils.executeSqlScript(c, new ClassPathResource("migration-v2.sql"));
                } else if (version != 2) {
                    throw new IllegalStateException("Versão de banco incompatível: " + version);
                }
                try (var st = c.createStatement(); var rs = st.executeQuery("PRAGMA foreign_key_check")) {
                    if (rs.next()) throw new IllegalStateException("Falha de integridade referencial na migração");
                }
                c.commit();
            } catch (Exception e) {
                c.rollback();
                throw e;
            } finally {
                c.setAutoCommit(true);
            }
        } catch (Exception e) {
            ds.close();
            throw e;
        }
        return ds;

    }
}
