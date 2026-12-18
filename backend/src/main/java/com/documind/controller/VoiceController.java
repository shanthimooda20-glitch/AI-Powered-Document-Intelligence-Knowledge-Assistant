package com.documind.controller;

import com.documind.ai.GroqTranscriptionService;
import com.documind.dto.ai.VoiceTranscriptionResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/voice")
@Tag(name = "Voice", description = "Provider-backed speech transcription")
public class VoiceController {

    private final GroqTranscriptionService transcriptionService;

    public VoiceController(GroqTranscriptionService transcriptionService) {
        this.transcriptionService = transcriptionService;
    }

    @PostMapping(value = "/transcribe", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Transcribe an audio recording with Groq Whisper")
    public ResponseEntity<VoiceTranscriptionResponse> transcribe(
            @RequestParam("audio") MultipartFile audio,
            @RequestParam(value = "language", required = false) String language
    ) {
        String text = transcriptionService.transcribe(audio, language);
        return ResponseEntity.ok(new VoiceTranscriptionResponse(text));
    }
}
