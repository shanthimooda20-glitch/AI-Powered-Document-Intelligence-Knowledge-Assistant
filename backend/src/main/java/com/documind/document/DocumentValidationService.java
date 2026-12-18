package com.documind.document;

import com.documind.config.AppProperties;
import com.documind.entity.User;
import com.documind.exception.BadRequestException;
import com.documind.exception.ConflictException;
import com.documind.repository.DocumentRepository;
import com.documind.util.HashUtil;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.apache.tika.Tika;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
public class DocumentValidationService {

    private static final Set<String> ALLOWED_EXTENSIONS = Set.of("pdf", "docx", "txt");
    private static final Map<String, Set<String>> EXTENSION_TO_MIMES = Map.of(
            "pdf", Set.of("application/pdf"),
            "docx", Set.of(
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    "application/x-tika-ooxml",
                    "application/zip"
            ),
            "txt", Set.of("text/plain", "application/octet-stream")
    );

    private final Tika tika = new Tika();
    private final DocumentRepository documentRepository;
    private final AppProperties appProperties;

    public DocumentValidationService(DocumentRepository documentRepository, AppProperties appProperties) {
        this.documentRepository = documentRepository;
        this.appProperties = appProperties;
    }

    public ValidatedFile validate(MultipartFile file, User user, long currentStorageUsed) {
        if (file == null || file.isEmpty() || file.getSize() == 0) {
            throw new BadRequestException("Uploaded file must not be empty");
        }

        long maxSize = appProperties.storage() != null && appProperties.storage().maxFileSizeBytes() > 0
                ? appProperties.storage().maxFileSizeBytes()
                : 26_214_400L;
        if (file.getSize() > maxSize) {
            throw new BadRequestException("File exceeds maximum allowed size of " + (maxSize / (1024 * 1024)) + " MB");
        }

        if (currentStorageUsed + file.getSize() > user.getStorageQuotaBytes()) {
            throw new BadRequestException("User storage quota exceeded. Delete older documents to upload new files.");
        }

        String originalName = sanitizeOriginalFilename(file.getOriginalFilename());
        String extension = extractExtension(originalName);
        if (!ALLOWED_EXTENSIONS.contains(extension)) {
            throw new BadRequestException("Unsupported file extension. Only PDF, DOCX, and TXT files are allowed.");
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException ex) {
            throw new BadRequestException("Unable to read uploaded file bytes");
        }

        if (bytes.length == 0) {
            throw new BadRequestException("Uploaded file contains no data");
        }

        String detectedMime = detectSafeMime(bytes, originalName, extension);
        String fileHash = HashUtil.sha256Hex(bytes);

        if (documentRepository.existsByUserIdAndFileHash(user.getId(), fileHash)) {
            throw new ConflictException("Duplicate file detected: '" + originalName + "' has already been uploaded.");
        }

        return new ValidatedFile(originalName, extension, detectedMime, bytes, fileHash);
    }

    private String detectSafeMime(byte[] bytes, String filename, String extension) {
        String detected = tika.detect(bytes, filename);
        if (detected == null) {
            throw new BadRequestException("Unable to verify file content type");
        }
        String normalizedDetected = detected.toLowerCase(Locale.ROOT).split(";")[0].trim();

        // Reject executable or script signatures regardless of extension
        if (normalizedDetected.contains("executable")
                || normalizedDetected.contains("x-msdownload")
                || normalizedDetected.contains("x-sh")
                || normalizedDetected.contains("javascript")
                || normalizedDetected.contains("html")) {
            throw new BadRequestException("Potentially unsafe file content detected (" + normalizedDetected + ")");
        }

        if ("pdf".equals(extension)) {
            if (!hasPdfMagic(bytes) || !EXTENSION_TO_MIMES.get("pdf").contains(normalizedDetected)) {
                throw new BadRequestException("Invalid PDF file signature or MIME type");
            }
            return "application/pdf";
        }

        if ("docx".equals(extension)) {
            if (!hasZipMagic(bytes) || !EXTENSION_TO_MIMES.get("docx").contains(normalizedDetected)) {
                throw new BadRequestException("Invalid DOCX file signature or MIME type");
            }
            return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
        }

        // TXT: require strict UTF-8 and reject binary/control-character content.
        if (containsBinaryNullBytes(bytes)) {
            throw new BadRequestException("Invalid TXT file: binary content detected");
        }
        try {
            StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes));
        } catch (java.nio.charset.CharacterCodingException ex) {
            throw new BadRequestException("Invalid TXT file: content must be valid UTF-8 text");
        }
        return "text/plain";
    }

    private boolean hasPdfMagic(byte[] bytes) {
        return bytes.length >= 4
                && bytes[0] == '%'
                && bytes[1] == 'P'
                && bytes[2] == 'D'
                && bytes[3] == 'F';
    }

    private boolean hasZipMagic(byte[] bytes) {
        return bytes.length >= 4
                && bytes[0] == 'P'
                && bytes[1] == 'K'
                && (bytes[2] == 3 || bytes[2] == 5 || bytes[2] == 7)
                && (bytes[3] == 4 || bytes[3] == 6 || bytes[3] == 8);
    }

    private boolean containsBinaryNullBytes(byte[] bytes) {
        int limit = Math.min(bytes.length, 8192);
        for (int i = 0; i < limit; i++) {
            if (bytes[i] == 0) {
                return true;
            }
        }
        return false;
    }

    public static String sanitizeOriginalFilename(String filename) {
        if (filename == null || filename.isBlank()) {
            return "untitled";
        }
        String base = filename.replace('\\', '/');
        int lastSlash = base.lastIndexOf('/');
        if (lastSlash >= 0) {
            base = base.substring(lastSlash + 1);
        }
        base = base.replaceAll("[\\x00-\\x1F\\x7F]", "_").replaceAll("[^a-zA-Z0-9._\\- ]", "_").trim();
        if (base.length() > 255) {
            base = base.substring(0, 255);
        }
        return base.isEmpty() ? "untitled" : base;
    }

    private String extractExtension(String filename) {
        int dot = filename.lastIndexOf('.');
        if (dot < 0 || dot == filename.length() - 1) {
            return "";
        }
        return filename.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    public record ValidatedFile(
            String originalFilename,
            String extension,
            String contentType,
            byte[] bytes,
            String fileHash
    ) {
    }
}
