package com.documind.security;

import com.documind.config.AppProperties;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;
import javax.crypto.SecretKey;
import org.springframework.stereotype.Component;

@Component
public class JwtService {

    public static final String TOKEN_TYPE_ACCESS = "access";
    public static final String TOKEN_TYPE_REFRESH = "refresh";
    public static final String ISSUER = "documind-ai";

    private final SecretKey signingKey;
    private final long accessExpirationMs;
    private final long refreshExpirationMs;

    public JwtService(AppProperties appProperties) {
        String secret = appProperties.jwt().secret();
        if (secret == null || secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalStateException("JWT secret must be at least 32 bytes long");
        }
        this.signingKey = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.accessExpirationMs = appProperties.jwt().accessExpirationMs();
        this.refreshExpirationMs = appProperties.jwt().refreshExpirationMs();
    }

    public String generateAccessToken(UserPrincipal principal) {
        return buildToken(principal, TOKEN_TYPE_ACCESS, accessExpirationMs);
    }

    public String generateRefreshToken(UserPrincipal principal) {
        return buildToken(principal, TOKEN_TYPE_REFRESH, refreshExpirationMs);
    }

    private String buildToken(UserPrincipal principal, String type, long ttlMs) {
        Instant now = Instant.now();
        return Jwts.builder()
                .subject(principal.getId().toString())
                .issuer(ISSUER)
                .id(UUID.randomUUID().toString())
                .claim("email", principal.getUsername())
                .claim("role", principal.getRole())
                .claim("type", type)
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plusMillis(ttlMs)))
                .signWith(signingKey)
                .compact();
    }

    public Claims parseClaims(String token) {
        return Jwts.parser()
                .verifyWith(signingKey)
                .requireIssuer(ISSUER)
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }

    public boolean isValidToken(String token, String expectedType) {
        try {
            Claims claims = parseClaims(token);
            String type = claims.get("type", String.class);
            return expectedType.equals(type)
                    && claims.getId() != null
                    && !claims.getId().isBlank()
                    && claims.getExpiration().after(new Date());
        } catch (JwtException | IllegalArgumentException ex) {
            return false;
        }
    }

    public UUID extractUserId(String token) {
        return UUID.fromString(parseClaims(token).getSubject());
    }

    public long getAccessExpirationSeconds() {
        return accessExpirationMs / 1000L;
    }
}
