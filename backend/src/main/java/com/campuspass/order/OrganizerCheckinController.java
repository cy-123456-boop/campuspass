package com.campuspass.order;

import com.campuspass.order.dto.CheckinTicketView;
import com.campuspass.order.dto.VerifyRequest;
import com.campuspass.security.AuthPrincipal;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/organizer")
public class OrganizerCheckinController {

    private final CheckinService checkinService;

    public OrganizerCheckinController(CheckinService checkinService) {
        this.checkinService = checkinService;
    }

    @GetMapping("/activities/{activityId}/roster")
    public List<CheckinTicketView> roster(@PathVariable Long activityId,
                                          @RequestParam(required = false) String status,
                                          @AuthenticationPrincipal AuthPrincipal principal) {
        return checkinService.listRoster(principal, activityId, status);
    }

    @GetMapping("/checkins/{ticketCode}")
    public CheckinTicketView preview(@PathVariable String ticketCode,
                                     @AuthenticationPrincipal AuthPrincipal principal) {
        return checkinService.preview(principal, ticketCode);
    }

    @PostMapping("/checkins/verify")
    public CheckinTicketView verify(@Valid @RequestBody VerifyRequest request,
                                    @AuthenticationPrincipal AuthPrincipal principal) {
        return checkinService.verify(principal, request.ticketCode());
    }
}
