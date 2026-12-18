package com.documind.config;

import jakarta.annotation.PostConstruct;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

@Component
@Profile("prod")
public class ProductionConfigValidator {

    private final AppProperties appProperties;

    public ProductionConfigValidator(AppProperties appProperties) {
        this.appProperties = appProperties;
    }

    @PostConstruct
    public void validate() {
        String secret = appProperties.jwt() == null ? null : appProperties.jwt().secret();
        if (secret == null || secret.isBlank()
                || secret.startsWith("change_me")
                || secret.startsWith("dev-only")
                || secret.getBytes(java.nio.charset.StandardCharsets.UTF_8).length < 32) {
            throw new IllegalStateException("JWT_SECRET must be configured with at least 32 bytes in production");
        }
    }
}
