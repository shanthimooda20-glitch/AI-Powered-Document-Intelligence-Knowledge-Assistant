package com.documind.service;

import com.documind.dto.auth.MessageResponse;
import com.documind.dto.user.ChangePasswordRequest;
import com.documind.dto.user.UpdateProfileRequest;
import com.documind.dto.user.UserProfileResponse;
import com.documind.entity.User;
import com.documind.exception.BadRequestException;
import com.documind.exception.ResourceNotFoundException;
import com.documind.repository.RefreshTokenRepository;
import com.documind.repository.UserRepository;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class UserProfileService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final Optional<StorageStatsProvider> storageStatsProvider;
    private final RefreshTokenRepository refreshTokenRepository;

    public UserProfileService(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            Optional<StorageStatsProvider> storageStatsProvider,
            RefreshTokenRepository refreshTokenRepository
    ) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.storageStatsProvider = storageStatsProvider;
        this.refreshTokenRepository = refreshTokenRepository;
    }

    @Transactional(readOnly = true)
    public UserProfileResponse getProfile(UUID userId) {
        User user = findUser(userId);
        return toResponse(user);
    }

    @Transactional
    public UserProfileResponse updateProfile(UUID userId, UpdateProfileRequest request) {
        User user = findUser(userId);
        if (request.fullName() != null && !request.fullName().isBlank()) {
            user.setFullName(request.fullName().trim());
        }
        if (request.themePreference() != null && !request.themePreference().isBlank()) {
            user.setThemePreference(request.themePreference().trim());
        }
        User saved = userRepository.save(user);
        return toResponse(saved);
    }

    @Transactional
    public MessageResponse changePassword(UUID userId, ChangePasswordRequest request) {
        User user = findUser(userId);
        if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
            throw new BadRequestException("Current password is incorrect");
        }
        if (request.currentPassword().equals(request.newPassword())) {
            throw new BadRequestException("New password must be different from current password");
        }
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        userRepository.save(user);
        refreshTokenRepository.revokeActiveTokensForUser(userId, Instant.now());
        return new MessageResponse("Password updated successfully.");
    }

    private User findUser(UUID userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
    }

    private UserProfileResponse toResponse(User user) {
        StorageStatsProvider.StorageStats stats = storageStatsProvider
                .map(provider -> provider.getStorageStats(user.getId()))
                .orElse(new StorageStatsProvider.StorageStats(0L, 0L));

        return new UserProfileResponse(
                user.getId(),
                user.getFullName(),
                user.getEmail(),
                user.getRole(),
                user.getThemePreference(),
                stats.storageUsedBytes(),
                user.getStorageQuotaBytes(),
                stats.documentCount(),
                user.getCreatedAt()
        );
    }
}
