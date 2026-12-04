
package br.com.soel.config;

import br.com.soel.core.Store;
import org.springframework.context.annotation.*;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;

@Configuration
public class SecurityConfig {

    @Bean
    PasswordEncoder encoder() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    UserDetailsService users(Store s) {
        return name -> {
            var rows = s.list(
                "SELECT * FROM users WHERE username=? AND active=1",
                name
            );

            if (rows.isEmpty()) {
                throw new UsernameNotFoundException("Usuário inválido");
            }

            var u = rows.getFirst();

            return User.withUsername(name)
                .password(u.get("password").toString())
                .roles(u.get("role").toString())
                .build();
        };
    }

    @Bean
    SecurityFilterChain security(HttpSecurity http) throws Exception {

        var csrf = new CsrfTokenRequestAttributeHandler();

        http.csrf(c -> c
            .csrfTokenRepository(
                CookieCsrfTokenRepository.withHttpOnlyFalse()
            )
            .csrfTokenRequestHandler(csrf)
        );

        http.authorizeHttpRequests(a -> a
            .requestMatchers(
                "/",
                "/index.html",
                "/assets/**",
                "/logo.png",
                "/api/csrf",
                "/api/setup",
                "/api/health",
                "/login"
            ).permitAll()
            .requestMatchers("/api/admin/**").hasRole("ADMIN")
            .requestMatchers("/api/**").authenticated()
            .anyRequest().denyAll()
        );

        http.formLogin(f -> f
            .loginProcessingUrl("/login")
            .successHandler((r, p, a) -> p.setStatus(204))
            .failureHandler((r, p, e) -> p.sendError(401))
        );

        http.logout(l -> l
            .logoutUrl("/logout")
            .logoutSuccessHandler((r, p, a) -> p.setStatus(204))
        );

        http.exceptionHandling(e -> e
            .authenticationEntryPoint(
                (r, p, x) -> p.sendError(401)
            )
        );

        http.headers(h -> h.contentSecurityPolicy(c ->
            c.policyDirectives(
                "default-src 'self'; " +
                "script-src 'self'; " +
                "style-src 'self' 'unsafe-inline'; " +
                "img-src 'self' data:; " +
                "connect-src 'self'; " +
                "object-src 'none'; " +
                "frame-ancestors 'none'; " +
                "base-uri 'self'; " +
                "form-action 'self'"
            )
        ));

        return http.build();
    }
}