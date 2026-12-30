package com.campuspass.activity;

import com.campuspass.activity.dto.ActivityView;
import com.campuspass.activity.dto.RejectRequest;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/admin/activities")
public class AdminActivityController {

    private final ActivityService activityService;

    public AdminActivityController(ActivityService activityService) {
        this.activityService = activityService;
    }

    @GetMapping
    public List<ActivityView> list(@RequestParam(required = false) String status) {
        return activityService.listForAdmin(status);
    }

    @PostMapping("/{id}/approve")
    public ActivityView approve(@PathVariable Long id) {
        return activityService.approve(id);
    }

    @PostMapping("/{id}/reject")
    public ActivityView reject(@PathVariable Long id, @Valid @RequestBody RejectRequest request) {
        return activityService.reject(id, request.reason());
    }
}
