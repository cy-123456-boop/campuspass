package com.campuspass.activity;

import com.campuspass.activity.dto.ActivityCreateRequest;
import com.campuspass.activity.dto.ActivityView;
import com.campuspass.security.AuthPrincipal;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/organizer/activities")
public class OrganizerActivityController {

    private final ActivityService activityService;

    public OrganizerActivityController(ActivityService activityService) {
        this.activityService = activityService;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ActivityView create(@AuthenticationPrincipal AuthPrincipal principal,
                               @Valid @RequestBody ActivityCreateRequest request) {
        return activityService.create(principal, request);
    }

    @GetMapping
    public List<ActivityView> list(@AuthenticationPrincipal AuthPrincipal principal,
                                   @RequestParam(required = false) String status,
                                   @RequestParam(required = false) String keyword) {
        return activityService.listOwn(principal, status, keyword);
    }

    @GetMapping("/{id}")
    public ActivityView detail(@PathVariable Long id,
                               @AuthenticationPrincipal AuthPrincipal principal) {
        return activityService.detailOwn(id, principal);
    }

    @PutMapping("/{id}")
    public ActivityView update(@PathVariable Long id,
                               @AuthenticationPrincipal AuthPrincipal principal,
                               @Valid @RequestBody ActivityCreateRequest request) {
        return activityService.update(id, principal, request);
    }

    @PostMapping("/{id}/submit")
    public ActivityView submit(@PathVariable Long id,
                               @AuthenticationPrincipal AuthPrincipal principal) {
        return activityService.submit(id, principal);
    }
}
