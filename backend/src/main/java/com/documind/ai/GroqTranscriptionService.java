package com.documind.ai;

import com.documind.config.AppProperties;
import com.documind.exception.BadRequestException;
import com.documind.exception.ServiceUnavailableException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
public class GroqTranscriptionService {

    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    @Value("${documind.ai.groq.transcription-model:whisper-large-v3-turbo}")
    private String transcriptionModel = "whisper-large-v3-turbo";

    public GroqTranscriptionService(AppProperties appProperties, ObjectMapper objectMapper) {
        this.appProperties = appProperties;
        this.objectMapper = objectMapper;
        int timeout = appProperties.ai() != null && appProperties.ai().requestTimeoutSeconds() > 0
                ? appProperties.ai().requestTimeoutSeconds() : 45;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(timeout))
                .build();
    }

    public String transcribe(MultipartFile audio, String language) {
        if (audio == null || audio.isEmpty()) {
            throw new BadRequestException("Audio recording is empty");
        }
        if (audio.getSize() > 10 * 1024 * 1024) {
            throw new BadRequestException("Audio recording exceeds 10 MB");
        }

        String apiKey = System.getenv("GROQ_API_KEY");
        if (apiKey == null || apiKey.isBlank()) {
            apiKey = appProperties.ai() != null && appProperties.ai().groq() != null
                    ? appProperties.ai().groq().apiKey() : null;
        }
        if (apiKey == null || apiKey.isBlank()) {
            throw new ServiceUnavailableException("GROQ_API_KEY is not configured");
        }

        try {
            String boundary = "documind-" + UUID.randomUUID();
            byte[] body = buildMultipartBody(audio, language, boundary);
            String baseUrl = appProperties.ai() != null
                    && appProperties.ai().groq() != null
                    && appProperties.ai().groq().baseUrl() != null
                    ? appProperties.ai().groq().baseUrl().replaceAll("/$", "")
                    : "https://api.groq.com/openai/v1";
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(baseUrl + "/audio/transcriptions"))
                    .timeout(Duration.ofSeconds(appProperties.ai() != null
                            && appProperties.ai().requestTimeoutSeconds() > 0
                            ? appProperties.ai().requestTimeoutSeconds() : 45))
                    .header("Authorization", "Bearer " + apiKey.trim())
                    .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                    .POST(HttpRequest.BodyPublishers.ofByteArray(body))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 429) {
                throw new ServiceUnavailableException("Groq transcription quota or rate limit was reached. Please retry.");
            }
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new ServiceUnavailableException("Groq speech transcription is temporarily unavailable");
            }

            JsonNode root = objectMapper.readTree(response.body());
            String text = root.path("text").asText("").trim();
            if (text.isBlank()) {
                return "";
            }
            return text;
        } catch (ServiceUnavailableException ex) {
            throw ex;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new ServiceUnavailableException("Speech transcription timed out");
        } catch (Exception ex) {
            org.slf4j.LoggerFactory.getLogger(GroqTranscriptionService.class)
                    .warn("Groq transcription request failed: {}", ex.getMessage(), ex);
            throw new ServiceUnavailableException("Speech transcription could not be completed");
        }
    }

    private byte[] buildMultipartBody(MultipartFile audio, String language, String boundary) throws Exception {
        ByteArrayOutputStream output = new ByteArrayOutputStream();

        String model = (transcriptionModel != null && !transcriptionModel.isBlank())
                ? transcriptionModel.trim()
                : "whisper-large-v3-turbo";
        appendField(output, boundary, "model", model);
        if (language != null && !language.isBlank()) {
            String iso = language.startsWith("te") ? "te" : "en";
            appendField(output, boundary, "language", iso);
        }

        String filename = "voice-recording.webm";
        if (audio.getOriginalFilename() != null && !audio.getOriginalFilename().isBlank()) {
            filename = audio.getOriginalFilename();
        }
        String header = "--" + boundary + "\r\n"
                + "Content-Disposition: form-data; name=\"file\"; filename=\"" + filename + "\"\r\n"
                + "Content-Type: " + (audio.getContentType() != null ? audio.getContentType() : "audio/webm") + "\r\n\r\n";
        output.write(header.getBytes(StandardCharsets.UTF_8));
        output.write(audio.getBytes());
        output.write("\r\n".getBytes(StandardCharsets.UTF_8));
        output.write(("--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
        return output.toByteArray();
    }

    private void appendField(ByteArrayOutputStream output, String boundary, String name, String value) throws Exception {
        String field = "--" + boundary + "\r\n"
                + "Content-Disposition: form-data; name=\"" + name + "\"\r\n\r\n"
                + value + "\r\n";
        output.write(field.getBytes(StandardCharsets.UTF_8));
    }
}
