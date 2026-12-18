package com.documind.ai;

import com.documind.config.AppProperties;
import com.documind.exception.ServiceUnavailableException;
import com.google.genai.Client;
import com.google.genai.types.Content;
import com.google.genai.types.ContentEmbedding;
import com.google.genai.types.EmbedContentConfig;
import com.google.genai.types.EmbedContentResponse;
import com.google.genai.types.GenerateContentConfig;
import com.google.genai.types.GenerateContentResponse;
import com.google.genai.types.Part;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;

@Service
@ConditionalOnProperty(name = "documind.ai.provider", havingValue = "gemini", matchIfMissing = true)
public class GoogleGenAiGateway implements GeminiGateway {

    private static final Logger log = LoggerFactory.getLogger(GoogleGenAiGateway.class);

    private final AppProperties appProperties;
    private volatile Client cachedClient;

    public GoogleGenAiGateway(AppProperties appProperties) {
        this.appProperties = appProperties;
    }

    @Override
    public float[] generateEmbedding(String text, String taskType) {
        Client client = requireClient();
        String model = appProperties.gemini().embeddingModel();
        int dimensions = appProperties.gemini().embeddingDimensions() > 0
                ? appProperties.gemini().embeddingDimensions()
                : 768;

        try {
            EmbedContentConfig config = EmbedContentConfig.builder()
                    .outputDimensionality(dimensions)
                    .taskType(taskType)
                    .build();

            EmbedContentResponse response = client.models.embedContent(model, text, config);
            List<ContentEmbedding> embeddings = response.embeddings().orElse(List.of());
            if (embeddings.isEmpty()) {
                throw new ServiceUnavailableException("Gemini API returned an empty embedding response");
            }
            List<Float> values = embeddings.get(0).values().orElse(List.of());
            if (values.isEmpty()) {
                throw new ServiceUnavailableException("Gemini API returned an embedding without vector values");
            }

            float[] vector = new float[values.size()];
            for (int i = 0; i < values.size(); i++) {
                vector[i] = values.get(i);
            }
            if (vector.length != dimensions) {
                throw new ServiceUnavailableException("AI embedding service returned an incompatible vector dimension");
            }
            return vector;
        } catch (ServiceUnavailableException ex) {
            throw ex;
        } catch (Exception ex) {
            log.error("Gemini embedding generation failed: {}", ex.getMessage(), ex);
            throw new ServiceUnavailableException("AI embedding service is temporarily unavailable");
        }
    }

    @Override
    public GeminiAnswer generateGroundedAnswer(String systemInstruction, String userPrompt) {
        Client client = requireClient();
        String model = appProperties.gemini().chatModel();

        try {
            GenerateContentConfig config = GenerateContentConfig.builder()
                    .systemInstruction(Content.fromParts(Part.fromText(systemInstruction)))
                    .temperature(0.2f)
                    .maxOutputTokens(2048)
                    .build();

            GenerateContentResponse response = client.models.generateContent(model, userPrompt, config);
            String text = response.text();
            if (text == null || text.isBlank()) {
                throw new ServiceUnavailableException("Gemini API returned an empty response");
            }
            int tokens = response.usageMetadata()
                    .flatMap(usage -> usage.totalTokenCount())
                    .orElse(0);
            return new GeminiAnswer(text.trim(), tokens);
        } catch (ServiceUnavailableException ex) {
            throw ex;
        } catch (Exception ex) {
            log.error("Gemini generation failed: {}", ex.getMessage(), ex);
            throw new ServiceUnavailableException("AI generation service is temporarily unavailable");
        }
    }

    private Client requireClient() {
        String apiKey = appProperties.gemini() != null ? appProperties.gemini().apiKey() : null;
        if (apiKey == null || apiKey.isBlank() || apiKey.startsWith("your_google_gemini_api_key")) {
            throw new ServiceUnavailableException(
                    "GOOGLE_API_KEY is not configured. Set GOOGLE_API_KEY in your environment to enable AI features."
            );
        }
        if (cachedClient == null) {
            synchronized (this) {
                if (cachedClient == null) {
                    cachedClient = Client.builder().apiKey(apiKey.trim()).build();
                }
            }
        }
        return cachedClient;
    }
}
