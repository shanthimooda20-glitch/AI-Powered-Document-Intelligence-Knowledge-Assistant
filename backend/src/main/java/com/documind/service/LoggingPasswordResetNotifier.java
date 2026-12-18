package com.documind.service;

import com.documind.config.AppProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

@Component
public class LoggingPasswordResetNotifier implements PasswordResetNotifier {

    private static final Logger log = LoggerFactory.getLogger(LoggingPasswordResetNotifier.class);
    private final AppProperties appProperties;

    public LoggingPasswordResetNotifier(AppProperties appProperties) {
        this.appProperties = appProperties;
    }

    @Override
    public void sendResetLink(String email, String fullName, String rawToken) {
        String baseUrl = appProperties.frontend() != null && appProperties.frontend().baseUrl() != null
                ? appProperties.frontend().baseUrl()
                : "http://localhost:5173";
        log.info("Password reset requested for {}. Reset link ready at {}/reset-password?token=[REDACTED]",
                email, baseUrl);
    }
}
