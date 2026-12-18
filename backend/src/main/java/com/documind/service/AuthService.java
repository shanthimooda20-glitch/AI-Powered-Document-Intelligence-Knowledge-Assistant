package com.documind.service;

import com.documind.config.AppProperties;
import com.documind.dto.auth.AuthResponse;
import com.documind.dto.auth.ForgotPasswordRequest;
import com.documind.dto.auth.LoginRequest;
import com.documind.dto.auth.MessageResponse;
import com.documind.dto.auth.RefreshTokenRequest;
import com.documind.dto.auth.RegisterRequest;
import com.documind.dto.auth.ResetPasswordRequest;
import com.documind.entity.PasswordResetToken;
import com.documind.entity.RefreshToken;
import com.documind.entity.User;
import com.documind.exception.BadRequestException;
import com.documind.exception.ConflictException;
import com.documind.exception.UnauthorizedException;
import com.documind.repository.PasswordResetTokenRepository;
import com.documind.repository.RefreshTokenRepository;
import com.documind.repository.UserRepository;
import com.documind.security.JwtService;
import com.documind.security.UserPrincipal;
import com.documind.util.HashUtil;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.Locale;
import java.util.UUID;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final long RESET_TOKEN_EXPIRY_MINUTES = 30;

    private final UserRepository userRepository;
    private final PasswordResetTokenRepository resetTokenRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final PasswordResetNotifier resetNotifier;
    private final AppProperties appProperties;

    public AuthService(
            UserRepository userRepository,
            PasswordResetTokenRepository resetTokenRepository,
            RefreshTokenRepository refreshTokenRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            PasswordResetNotifier resetNotifier,
            AppProperties appProperties
    ) {
        this.userRepository = userRepository;
        this.resetTokenRepository = resetTokenRepository;
        this.refreshTokenRepository = refreshTokenRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.resetNotifier = resetNotifier;
        this.appProperties = appProperties;
    }

    @Transactional
    public AuthResponse register(RegisterRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase(Locale.ROOT);
        if (userRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new ConflictException("An account with this email already exists");
        }

        User user = new User();
        user.setFullName(request.fullName().trim());
        user.setEmail(normalizedEmail);
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setRole("USER");
        user.setThemePreference("system");
        long defaultQuota = appProperties.storage() != null && appProperties.storage().defaultUserQuotaBytes() > 0
                ? appProperties.storage().defaultUserQuotaBytes()
                : 262_144_000L;
        user.setStorageQuotaBytes(defaultQuota);

        User saved = userRepository.save(user);
        return issueAuthResponse(saved);
    }

    @Transactional
    public AuthResponse login(LoginRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase(Locale.ROOT);
        User user = userRepository.findByEmailIgnoreCase(normalizedEmail)
                .orElseThrow(() -> new UnauthorizedException("Invalid email or password"));

        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw new UnauthorizedException("Invalid email or password");
        }

        return issueAuthResponse(user);
    }

    @Transactional
    public AuthResponse refresh(RefreshTokenRequest request) {
        String token = request.refreshToken();
        if (!jwtService.isValidToken(token, JwtService.TOKEN_TYPE_REFRESH)) {
            throw new UnauthorizedException("Invalid or expired refresh token");
        }

        UUID userId = jwtService.extractUserId(token);
        RefreshToken stored = refreshTokenRepository.findByTokenHash(HashUtil.sha256Hex(token))
                .orElseThrow(() -> new UnauthorizedException("Invalid or expired refresh token"));

        Instant now = Instant.now();
        if (!stored.isActive(now) || !stored.getUser().getId().equals(userId)) {
            throw new UnauthorizedException("Invalid or expired refresh token");
        }

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new UnauthorizedException("Account no longer exists"));

        stored.setRevokedAt(now);
        AuthResponse response = issueAuthResponse(user);
        stored.setReplacedByTokenHash(HashUtil.sha256Hex(response.refreshToken()));
        refreshTokenRepository.save(stored);
        return response;
    }

    @Transactional
    public MessageResponse forgotPassword(ForgotPasswordRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase(Locale.ROOT);
        userRepository.findByEmailIgnoreCase(normalizedEmail).ifPresent(user -> {
            Instant now = Instant.now();
            resetTokenRepository.invalidateActiveTokensForUser(user.getId(), now);

            byte[] randomBytes = new byte[32];
            SECURE_RANDOM.nextBytes(randomBytes);
            String rawToken = Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes);

            PasswordResetToken resetToken = new PasswordResetToken();
            resetToken.setUser(user);
            resetToken.setTokenHash(HashUtil.sha256Hex(rawToken));
            resetToken.setExpiresAt(now.plus(RESET_TOKEN_EXPIRY_MINUTES, ChronoUnit.MINUTES));
            resetTokenRepository.save(resetToken);

            resetNotifier.sendResetLink(user.getEmail(), user.getFullName(), rawToken);
        });

        return new MessageResponse("If an account with that email exists, password reset instructions have been issued.");
    }

    @Transactional
    public MessageResponse resetPassword(ResetPasswordRequest request) {
        String tokenHash = HashUtil.sha256Hex(request.token().trim());
        PasswordResetToken resetToken = resetTokenRepository.findByTokenHash(tokenHash)
                .orElseThrow(() -> new BadRequestException("Invalid or expired password reset token"));

        Instant now = Instant.now();
        if (resetToken.isUsed() || resetToken.isExpired(now)) {
            throw new BadRequestException("Invalid or expired password reset token");
        }

        User user = resetToken.getUser();
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        userRepository.save(user);

        resetToken.setUsedAt(now);
        resetTokenRepository.save(resetToken);
        refreshTokenRepository.revokeActiveTokensForUser(user.getId(), now);

        return new MessageResponse("Password has been reset successfully.");
    }

    @Transactional
    public MessageResponse logout(UUID userId) {
        refreshTokenRepository.revokeActiveTokensForUser(userId, Instant.now());
        return new MessageResponse("Logged out successfully.");
    }

    private AuthResponse issueAuthResponse(User user) {
        UserPrincipal principal = new UserPrincipal(user);
        String accessToken = jwtService.generateAccessToken(principal);
        String refreshToken = jwtService.generateRefreshToken(principal);
        RefreshToken refresh = new RefreshToken();
        refresh.setUser(user);
        refresh.setTokenHash(HashUtil.sha256Hex(refreshToken));
        refresh.setExpiresAt(Instant.now().plusMillis(appProperties.jwt().refreshExpirationMs()));
        refreshTokenRepository.save(refresh);
        return new AuthResponse(
                accessToken,
                refreshToken,
                "Bearer",
                jwtService.getAccessExpirationSeconds(),
                new AuthResponse.UserSummary(
                        user.getId(),
                        user.getFullName(),
                        user.getEmail(),
                        user.getRole(),
                        user.getThemePreference()
                )
        );
    }
}
