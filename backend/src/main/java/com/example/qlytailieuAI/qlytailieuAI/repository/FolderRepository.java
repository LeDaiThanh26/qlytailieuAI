package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.Folder;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface FolderRepository extends JpaRepository<Folder, Integer> {
    List<Folder> findAllByUser_IdOrderByCreatedAtDesc(Integer userId);
    Optional<Folder> findByIdAndUser_Id(Integer id, Integer userId);
    boolean existsByParentFolder_Id(Integer parentFolderId);
    List<Folder> findAllByParentFolder_Id(Integer parentFolderId);
}
