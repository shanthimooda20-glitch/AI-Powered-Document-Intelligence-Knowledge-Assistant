package com.documind.service;

import java.util.UUID;

public interface StorageStatsProvider {

    StorageStats getStorageStats(UUID userId);

    record StorageStats(long storageUsedBytes, long documentCount) {
    }
}
