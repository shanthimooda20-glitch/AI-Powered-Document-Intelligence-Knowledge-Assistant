package com.documind.service;

public interface PasswordResetNotifier {
    void sendResetLink(String email, String fullName, String rawToken);
}
