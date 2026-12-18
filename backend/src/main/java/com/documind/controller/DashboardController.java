package com.documind.controller;

import com.documind.dto.dashboard.DashboardSummaryResponse;
import com.documind.security.CurrentUserProvider;
import com.documind.service.DashboardService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/dashboard")
@Tag(name = "Dashboard", description = "Aggregated workspace statistics and recent activity")
public class DashboardController {

    private final DashboardService dashboardService;
    private final CurrentUserProvider currentUserProvider;

    public DashboardController(DashboardService dashboardService, CurrentUserProvider currentUserProvider) {
        this.dashboardService = dashboardService;
        this.currentUserProvider = currentUserProvider;
    }

    @GetMapping("/summary")
    @Operation(summary = "Get real-time dashboard metrics, recent documents, and conversations")
    public ResponseEntity<DashboardSummaryResponse> summary() {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        return ResponseEntity.ok(dashboardService.getSummary(userId));
    }
}
