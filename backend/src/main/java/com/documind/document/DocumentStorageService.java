package com.documind.document;

import com.documind.config.AppProperties;
import com.documind.exception.BadRequestException;
import com.documind.exception.ResourceNotFoundException;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.UUID;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.stereotype.Service;

@Service
public class DocumentStorageService {

    private final Path rootLocation;

    public DocumentStorageService(AppProperties appProperties) {
        String configured = appProperties.storage() != null && appProperties.storage().basePath() != null
                ? appProperties.storage().basePath()
                : "./storage/documents";
        this.rootLocation = Paths.get(configured).toAbsolutePath().normalize();
        try {
            Files.createDirectories(this.rootLocation);
        } catch (IOException ex) {
            throw new IllegalStateException("Could not initialize document storage directory", ex);
        }
    }

    public String store(UUID userId, String sanitizedFilename, byte[] bytes) {
        try {
            Path userDir = rootLocation.resolve(userId.toString()).normalize();
            if (!userDir.startsWith(rootLocation)) {
                throw new BadRequestException("Invalid user storage directory");
            }
            Files.createDirectories(userDir);

            String storedFilename = UUID.randomUUID() + "_" + sanitizedFilename;
            Path destination = userDir.resolve(storedFilename).normalize();
            if (!destination.startsWith(userDir)) {
                throw new BadRequestException("Invalid target file path");
            }

            Files.write(destination, bytes);
            return rootLocation.relativize(destination).toString().replace('\\', '/');
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to store document file", ex);
        }
    }

    public byte[] readBytes(String relativeStoragePath) {
        Path path = resolveSafe(relativeStoragePath);
        try {
            return Files.readAllBytes(path);
        } catch (IOException ex) {
            throw new ResourceNotFoundException("Stored document file could not be read");
        }
    }

    public Resource loadAsResource(String relativeStoragePath) {
        Path path = resolveSafe(relativeStoragePath);
        try {
            Resource resource = new UrlResource(path.toUri());
            if (!resource.exists() || !resource.isReadable()) {
                throw new ResourceNotFoundException("Document file not found in storage");
            }
            return resource;
        } catch (IOException ex) {
            throw new ResourceNotFoundException("Document file not found in storage");
        }
    }

    public void deleteQuietly(String relativeStoragePath) {
        if (relativeStoragePath == null || relativeStoragePath.isBlank()) {
            return;
        }
        try {
            Path path = resolveSafe(relativeStoragePath);
            Files.deleteIfExists(path);
        } catch (Exception ignored) {
        }
    }

    private Path resolveSafe(String relativeStoragePath) {
        Path resolved = rootLocation.resolve(relativeStoragePath).normalize();
        if (!resolved.startsWith(rootLocation)) {
            throw new BadRequestException("Access outside storage root is forbidden");
        }
        return resolved;
    }
}
