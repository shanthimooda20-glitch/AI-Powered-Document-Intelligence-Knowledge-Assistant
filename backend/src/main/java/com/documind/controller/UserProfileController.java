package com.documind.controller;

import com.documind.dto.auth.MessageResponse;
import com.documind.dto.user.ChangePasswordRequest;
import com.documind.dto.user.UpdateProfileRequest;
import com.documind.dto.user.UserProfileResponse;
import com.documind.security.CurrentUserProvider;
import com.documind.service.UserProfileService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/users")
@Tag(name = "User Profile", description = "Manage authenticated user profile and password")
public class UserProfileController {

    private final UserProfileService userProfileService;
    private final CurrentUserProvider currentUserProvider;

    public UserProfileController(
            UserProfileService userProfileService,
            CurrentUserProvider currentUserProvider
    ) {
        this.userProfileService = userProfileService;
        this.currentUserProvider = currentUserProvider;
    }

    @GetMapping("/profile")
    @Operation(summary = "Get current user profile and storage statistics")
    public ResponseEntity<UserProfileResponse> getProfile() {
        return ResponseEntity.ok(userProfileService.getProfile(currentUserProvider.requireCurrentUser().getId()));
    }

    @PatchMapping("/profile")
    @Operation(summary = "Update full name or theme preference")
    public ResponseEntity<UserProfileResponse> updateProfile(@Valid @RequestBody UpdateProfileRequest request) {
        return ResponseEntity.ok(
                userProfileService.updateProfile(currentUserProvider.requireCurrentUser().getId(), request)
        );
    }

    @PatchMapping("/change-password")
    @Operation(summary = "Change password for the authenticated user")
    public ResponseEntity<MessageResponse> changePassword(@Valid @RequestBody ChangePasswordRequest request) {
        return ResponseEntity.ok(
                userProfileService.changePassword(currentUserProvider.requireCurrentUser().getId(), request)
        );
    }
}
